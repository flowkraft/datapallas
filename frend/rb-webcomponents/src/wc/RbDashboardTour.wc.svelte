<svelte:options customElement={{ tag: "rb-dashboard-tour", shadow: "none" }} />

<!-- @component The "Take the Tour" button of a dashboard: one button that walks the reader through the whole page. -->

<!--
  rb-dashboard-tour — the "Take the Tour" button of a dashboard: one button above the whole page that
  starts a guided walk through what the dashboard can do (see shared/dashboard-tour.ts).

  Use, anywhere inside the dashboard (the page's bar is the place):
    <rb-dashboard-tour></rb-dashboard-tour>
    <rb-dashboard-tour label="Take the tour"></rb-dashboard-tour>

  The dashboard is the nearest `.rb-dashboard-root` above the button. The tour is optional: nobody has
  to press it, and a dashboard without the element has no tour.
-->

<script lang="ts">
  import { dashboardTourSteps } from '../shared/dashboard-tour';
  import { announceDemoEvent } from '../shared/demo-ready';
  import type { TourStep } from '../shared/tour';

  export let label: string = 'Take the Tour';

  let button: HTMLButtonElement;
  let open = false;

  async function startTour() {
    if (open || !button) return;
    open = true;
    const root: ParentNode = button.closest('.rb-dashboard-root') ?? document.body;
    // The explorer hands over its own steps: its first story, from the question to the answer.
    const cube = root.querySelector('rb-cube-renderer') as
      | (Element & { tourSteps?: () => TourStep[]; tourReady?: () => boolean; resetForTour?: () => Promise<void>; tourClose?: () => void })
      | null;
    // A reader who presses the button the moment the page opens is ahead of the cube: its stories are
    // still being read, and a tour made now would skip the whole explorer. Give it a moment.
    for (let waited = 0; cube?.tourReady && !cube.tourReady() && waited < 5000; waited += 100) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // A tour starts from scratch: the explorer is put back to how it was published, whatever was clicked before.
    await cube?.resetForTour?.();
    const cubeSteps = cube?.tourSteps?.() ?? [];
    if (cube && cubeSteps.length === 0) console.warn('rb-dashboard-tour: the explorer gave no steps (no stories yet, or it is read-only)');
    const tour: any = document.createElement('rb-tour');
    tour.steps = dashboardTourSteps({ root, cubeSteps });
    tour.autostart = true;
    // For the visitor statistics of a site that frames the dashboard: the tour, its steps, and how far it went.
    const dashboard = String((button.closest('rb-report') as any)?.reportId ?? '');
    announceDemoEvent(window, 'tour-start', dashboard, tour.steps.length);
    tour.addEventListener('tourstep', (e: CustomEvent) => announceDemoEvent(window, 'tour-step', dashboard, (e.detail?.step ?? 0) + 1));
    tour.addEventListener('tourend', (e: CustomEvent) => {
      announceDemoEvent(window, e.detail?.finished ? 'tour-finished' : 'tour-closed', dashboard, (e.detail?.step ?? 0) + 1);
      cube?.tourClose?.();
      open = false;
      tour.remove();
    });
    document.body.append(tour);
  }
</script>

<button bind:this={button} type="button" id="btnShowTour" class="rbdt-btn" disabled={open} on:click={startTour}
        title="A short guided tour of what this dashboard can do">
  <svg class="rbdt-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" /><path d="M10 8v8l6-4z" /></svg>
  {label}
</button>

<style>
  /*
   * Made to be found, quietly: gold leaf with a double frame, and a gleam of light that passes over it
   * every few seconds (none on hover, and none for readers who ask for less motion).
   * It reads on a light page and on a dark one.
   */
  .rbdt-btn {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 14px 26px 14px 22px;
    border: none;
    border-radius: 999px;
    background: linear-gradient(105deg, transparent 46%, rgba(255, 251, 238, 0.85) 50%, transparent 54%) 100% 0 / 300% 100% no-repeat, linear-gradient(#f1e2bb, #d8bb7a);
    color: #241c0e;
    font: 18px/1.1 Georgia, 'Times New Roman', serif;
    letter-spacing: 0.02em;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: inset 0 0 0 1px #c9a860, inset 0 0 0 3px #e9d6a6, inset 0 0 0 4px rgba(120, 88, 30, 0.35), 0 6px 22px rgba(0, 0, 0, 0.22), 0 0 26px rgba(212, 181, 111, 0.22);
    animation: rbdt-gleam 7s ease-in-out 1s infinite;
    transition: transform 0.2s, filter 0.2s;
  }
  .rbdt-btn:hover:not(:disabled) {
    transform: translateY(-1px);
    filter: brightness(1.05);
    animation: none;
  }
  .rbdt-btn:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  .rbdt-btn:disabled {
    cursor: default;
    opacity: 0.55;
    animation: none;
  }
  .rbdt-icon {
    width: 20px;
    height: 20px;
    flex: none;
  }
  .rbdt-icon circle {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
  }
  .rbdt-icon path {
    fill: currentColor;
  }
  @keyframes rbdt-gleam {
    35%, to { background-position: 0 0, 0 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .rbdt-btn {
      animation: none;
      transition: none;
    }
  }
</style>
