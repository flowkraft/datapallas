// The web components' sources, parsed with the components' own installed Svelte compiler: their declared API as a
// Custom Elements Manifest, and the options a JSON-only widget reads.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const componentsDir = join(moduleDir, '..', '..', 'frend', 'rb-webcomponents');
const sourcesDir = join(componentsDir, 'src', 'wc');

/** A node of the compiler's syntax tree: its kind, where it is in the source, and its children by name. */
interface AstNode {
  type: string;
  start: number;
  end: number;
  [child: string]: unknown;
}

interface SvelteCompiler {
  parse(source: string, options: { modern: true }): unknown;
}

// The compiler's CommonJS build, as the components' own `require('svelte/compiler')` finds it: its exports come in as
// the module's default export.
const compilerFile = createRequire(join(componentsDir, 'package.json')).resolve('svelte/compiler');
const loaded: { default: SvelteCompiler } = await import(pathToFileURL(compilerFile).href);
const compiler = loaded.default;

function isNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'
    && 'start' in value && typeof value.start === 'number' && 'end' in value && typeof value.end === 'number';
}

function child(node: AstNode | undefined, name: string): AstNode | undefined {
  const value = node?.[name];
  return isNode(value) ? value : undefined;
}

function children(node: AstNode | undefined, name: string): AstNode[] {
  const value = node?.[name];
  return Array.isArray(value) ? value.filter(isNode) : [];
}

function nameOf(node: AstNode | undefined): string | undefined {
  if (node?.type === 'Identifier' && typeof node.name === 'string') return node.name;
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  return undefined;
}

/** Every node under a value, depth first, each once. */
function* walk(value: unknown, seen = new Set<unknown>()): Generator<AstNode> {
  if (typeof value !== 'object' || value === null || seen.has(value)) return;
  seen.add(value);
  if (isNode(value)) yield value;
  for (const item of Array.isArray(value) ? value : Object.values(value)) yield* walk(item, seen);
}

/** One web component's source, parsed. */
export class Component {
  readonly file: string;
  readonly source: string;
  readonly root: unknown;

  constructor(file: string) {
    this.file = file;
    this.source = readFileSync(join(sourcesDir, file), 'utf8');
    this.root = compiler.parse(this.source, { modern: true });
  }

  /** The source of a node, on one line. */
  text(node: AstNode | undefined): string | undefined {
    return node && this.source.slice(node.start, node.end).replace(/\s+/g, ' ').trim();
  }

  /** Its purpose in one line: Svelte's component comment, `<!-- @component … -->`. */
  purpose(): string | undefined {
    return /<!--\s*@component\s+(.*?)\s*-->/.exec(this.source)?.[1];
  }

  tag(): string {
    const declared = /customElement=(?:"([^"]+)"|\{\{\s*tag:\s*"([^"]+)")/.exec(this.source);
    const tag = declared?.[1] ?? declared?.[2];
    if (!tag) throw new Error(`${this.file} declares no custom element tag`);
    return tag;
  }

  private instance(): AstNode[] {
    const root = isNode(this.root) ? this.root : undefined;
    return children(child(child(root, 'instance'), 'content'), 'body');
  }

  /** The props: every `export let|const`, with its type and default as written. */
  props(): { name: string; type?: string; default?: string; readonly: boolean }[] {
    return this.instance()
      .filter((statement) => statement.type === 'ExportNamedDeclaration')
      .map((statement) => child(statement, 'declaration'))
      .filter((declaration) => declaration?.type === 'VariableDeclaration')
      .flatMap((declaration) => children(declaration, 'declarations').map((declarator) => {
        const id = child(declarator, 'id');
        return {
          name: nameOf(id) ?? '?',
          type: this.text(child(child(id, 'typeAnnotation'), 'typeAnnotation')),
          default: this.text(child(declarator, 'init')),
          readonly: declaration?.kind === 'const',
        };
      }));
  }

  /** The public methods: every `export function`, with its parameters and return type as written. */
  methods(): { name: string; parameters: { name: string; type?: string; default?: string }[]; returns?: string }[] {
    return this.instance()
      .filter((statement) => statement.type === 'ExportNamedDeclaration')
      .map((statement) => child(statement, 'declaration'))
      .filter((declaration) => declaration?.type === 'FunctionDeclaration')
      .map((declaration) => ({
        name: nameOf(child(declaration, 'id')) ?? '?',
        parameters: children(declaration, 'params').map((parameter) => {
          const id = parameter.type === 'AssignmentPattern' ? child(parameter, 'left') : parameter;
          return {
            name: nameOf(id) ?? this.text(id) ?? '?',
            type: this.text(child(child(id, 'typeAnnotation'), 'typeAnnotation')),
            default: parameter.type === 'AssignmentPattern' ? this.text(child(parameter, 'right')) : undefined,
          };
        }),
        returns: this.text(child(child(declaration, 'returnType'), 'typeAnnotation')),
      }));
  }

  /**
   * The events it sends (its dispatcher's or a `new CustomEvent`), each with the keys of its detail. A name given by
   * a constant is the constant's value (declared in the component or exported by the module it imports it from); a
   * name given by a parameter of a helper is each name the helper's callers pass.
   */
  events(): Map<string, Set<string>> {
    const dispatchers = new Set<string>();
    for (const node of walk(this.root)) {
      const init = child(node, 'init');
      if (node.type === 'VariableDeclarator' && init?.type === 'CallExpression'
        && nameOf(child(init, 'callee')) === 'createEventDispatcher') {
        const name = nameOf(child(node, 'id'));
        if (name) dispatchers.add(name);
      }
    }
    const events = new Map<string, Set<string>>();
    const sent = (name: string | undefined, detail: AstNode | undefined) => {
      if (!name) return;
      const keys = events.get(name) ?? new Set<string>();
      if (detail?.type === 'ObjectExpression') {
        for (const property of children(detail, 'properties')) {
          keys.add(property.type === 'SpreadElement' ? '...' : nameOf(child(property, 'key')) ?? '?');
        }
      } else if (detail) {
        keys.add('...');
      }
      events.set(name, keys);
    };
    const send = (sending: AstNode, name: AstNode | undefined, detail: AstNode | undefined) => {
      const helper = name?.type === 'Identifier' ? this.helperTaking(sending, nameOf(name)) : undefined;
      if (!helper) {
        sent(this.valueOf(name), detail);
        return;
      }
      const detailAt = helper.parameters.indexOf(nameOf(detail) ?? '');
      for (const call of walk(this.root)) {
        if (call.type !== 'CallExpression' || nameOf(child(call, 'callee')) !== helper.name) continue;
        const passed = children(call, 'arguments');
        sent(this.valueOf(passed[helper.parameters.indexOf(nameOf(name) ?? '')]), detailAt < 0 ? detail : passed[detailAt]);
      }
    };
    for (const node of walk(this.root)) {
      const callee = nameOf(child(node, 'callee'));
      const [name, second] = children(node, 'arguments');
      if (node.type === 'CallExpression' && callee && dispatchers.has(callee)) send(node, name, second);
      if (node.type === 'NewExpression' && callee === 'CustomEvent') {
        const detail = children(second, 'properties').find((property) => nameOf(child(property, 'key')) === 'detail');
        send(node, name, child(detail, 'value'));
      }
    }
    return events;
  }

  /** A string a node stands for: a literal, or a constant declared here or exported by the module imported from. */
  private valueOf(node: AstNode | undefined): string | undefined {
    if (node?.type !== 'Identifier') return nameOf(node);
    const name = nameOf(node);
    for (const declarator of walk(this.root)) {
      const init = child(declarator, 'init');
      if (declarator.type === 'VariableDeclarator' && nameOf(child(declarator, 'id')) === name
        && init?.type === 'Literal' && typeof init.value === 'string') return init.value;
    }
    for (const declaration of walk(this.root)) {
      if (declaration.type !== 'ImportDeclaration') continue;
      const from = child(declaration, 'source');
      const imported = children(declaration, 'specifiers').some((specifier) => nameOf(child(specifier, 'local')) === name);
      if (!imported || typeof from?.value !== 'string' || !from.value.startsWith('.')) continue;
      const module = readFileSync(join(sourcesDir, `${from.value}.ts`), 'utf8');
      const exported = new RegExp(`export const ${name}\\s*=\\s*['"]([^'"]+)['"]`).exec(module);
      if (exported) return exported[1];
    }
    return name;
  }

  /** The named function around a node that takes `parameter`: its name and its parameters' names. */
  private helperTaking(node: AstNode, parameter: string | undefined): { name: string; parameters: string[] } | undefined {
    for (const candidate of walk(this.root)) {
      const isDeclaration = candidate.type === 'FunctionDeclaration';
      const init = child(candidate, 'init');
      const fn = isDeclaration ? candidate
        : candidate.type === 'VariableDeclarator' && (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression') ? init
          : undefined;
      if (!fn || fn.start > node.start || fn.end < node.end) continue;
      const parameters = children(fn, 'params').map((param) => nameOf(param) ?? '');
      const name = nameOf(child(candidate, 'id'));
      if (name && parameter && parameters.includes(parameter)) return { name, parameters };
    }
    return undefined;
  }

  /** The attributes it reads itself, off its own element (`hostEl.getAttribute('api-base-url')`). */
  readAttributes(): Set<string> {
    const attributes = new Set<string>();
    for (const node of walk(this.root)) {
      const callee = child(node, 'callee');
      const method = nameOf(child(callee, 'property'));
      const object = child(callee, 'object');
      const offAnother = object?.type === 'CallExpression' && nameOf(child(object, 'callee')) !== '$host';
      const [name] = children(node, 'arguments');
      if (node.type === 'CallExpression' && callee?.type === 'MemberExpression' && !offAnother
        && (method === 'getAttribute' || method === 'hasAttribute') && nameOf(name)) {
        attributes.add(nameOf(name) ?? '');
      }
    }
    return attributes;
  }

  /** The option names its `options` prop's type declares, or undefined when it has no such prop. */
  optionNames(): string[] | undefined {
    const options = this.instance()
      .filter((statement) => statement.type === 'ExportNamedDeclaration')
      .flatMap((statement) => children(child(statement, 'declaration'), 'declarations'))
      .find((declarator) => nameOf(child(declarator, 'id')) === 'options');
    if (!options) return undefined;
    const type = child(child(child(options, 'id'), 'typeAnnotation'), 'typeAnnotation');
    return children(type, 'members').map((member) => nameOf(child(member, 'key')) ?? '?').sort();
  }
}

/** The web components' sources (`src/wc/*.wc.svelte`), by file name. */
export function componentFiles(): string[] {
  return readdirSync(sourcesDir).filter((file) => file.endsWith('.wc.svelte')).sort();
}

function camelCase(attribute: string): string {
  return attribute.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/** The components' declared API in the Custom Elements Manifest format (schema 2.1.0). */
export function declaredApi(): object {
  return {
    schemaVersion: '2.1.0',
    modules: componentFiles().map((file) => {
      const component = new Component(file);
      const props = component.props();
      const propNames = new Set(props.map((prop) => prop.name));
      const read = [...component.readAttributes()].map((name) => ({
        name,
        ...(propNames.has(camelCase(name)) ? { fieldName: camelCase(name) } : {}),
      }));
      // Svelte's own attribute for every prop: its name in lower case.
      const svelte = props.map((prop) => ({ name: prop.name.toLowerCase(), fieldName: prop.name }));
      const attributes = [...new Map([...svelte, ...read].map((attribute) => [attribute.name, attribute])).values()]
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        kind: 'javascript-module',
        path: `frend/rb-webcomponents/src/wc/${file}`,
        declarations: [{
          kind: 'class',
          name: file.replace('.wc.svelte', ''),
          customElement: true,
          tagName: component.tag(),
          ...(component.purpose() ? { description: component.purpose() } : {}),
          attributes,
          members: [
            ...props.map((prop) => ({
              kind: 'field',
              name: prop.name,
              ...(prop.type ? { type: { text: prop.type } } : {}),
              ...(prop.default ? { default: prop.default } : {}),
              ...(prop.readonly ? { readonly: true } : {}),
            })),
            ...component.methods().map((method) => ({
              kind: 'method',
              name: method.name,
              parameters: method.parameters.map((parameter) => ({
                name: parameter.name,
                ...(parameter.type ? { type: { text: parameter.type } } : {}),
                ...(parameter.default ? { default: parameter.default } : {}),
              })),
              ...(method.returns ? { return: { type: { text: method.returns } } } : {}),
            })),
          ].sort((a, b) => a.name.localeCompare(b.name)),
          events: [...component.events()].sort(([a], [b]) => a.localeCompare(b)).map(([name, keys]) => ({
            name,
            type: { text: keys.size ? `CustomEvent<{ ${[...keys].sort().join(', ')} }>` : 'CustomEvent' },
          })),
        }],
        exports: [{ kind: 'custom-element-definition', name: component.tag(),
          declaration: { name: file.replace('.wc.svelte', ''), module: `frend/rb-webcomponents/src/wc/${file}` } }],
      };
    }),
  };
}
