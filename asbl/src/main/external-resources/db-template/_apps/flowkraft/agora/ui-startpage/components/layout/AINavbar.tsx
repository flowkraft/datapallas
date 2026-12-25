"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense, useState } from "react"
import { DAISY_THEMES, setTheme } from "@/lib/daisy-themes"
import { BrandLogo } from "@/components/shared/BrandLogo"
import { IconXMark, IconHamburger, IconSettings, IconEmail } from "@/components/shared/Icons"
import { useDpSession } from "@/components/layout/DpSession"
import { DashboardSwitcher } from "@/components/layout/DashboardSwitcher"
import { openHubWindow } from "@/lib/hub-window/windowStore"
import { openTeamSettings } from "@/lib/team/teamSettings"
import { logOut } from "@/lib/rb-api"

/**
 * The gear's menu, "Administration": the Team & AI Settings window (prompts, the team, AI providers) and the pages that are not for
 * the users who chat with the agents. Agents Events & Debug is opened from here only; nothing on /agents or an agent's page links to it.
 */
export const GEAR_ITEMS = [
  { id: "settings-agents-debug-button", href: "/agents-debug", label: "Agents Events & Debug" },
] as const

export function AINavbar() {
  // Same rule as the main application: the navigation disappears while a server waits for a sign-in,
  // because every destination in it needs one. The brand, the support link and the theme picker stay
  // — they are not navigation into the app.
  // A dashboard viewer is the other case with no navigation: everything in it authors something,
  // which is the one thing their account does not do. They get the dashboard switcher instead.
  // The AI links (and the gear, whose menu is GEAR_ITEMS) are for administrators; the
  // middleware refuses those routes to anybody else by the same useAi flag.
  const { needsSignIn, username, roleLabel, dashboardsOnly, canUseAi } = useDpSession()
  const pathname = usePathname()
  const [isOpen, setIsOpen] = useState(false)
  const [showSettings, setShowSettings] = useState(false) // the menu (the name's, or the gear on the desktop)
  const [themeOpen, setThemeOpen] = useState(false)
  const [currentTheme, setCurrentTheme] = useState("")
  const admin = !needsSignIn && !dashboardsOnly && canUseAi // the administration items, as the AI links

  const isActive = (path: string) =>
    pathname === path || pathname?.startsWith(path + "/")

  const navLinks = [
    { href: "/explore-data", label: "Explore Data" },
    { href: "/chat2db", label: "Chat2DB", ai: true },
    { href: "/agents", label: "Data Greeks (AI Crew)", ai: true },
    // Mnemosyne's home — the standalone Data Learning Tutor gets her own front door
    // (exactly like /chat2db is Athena's), instead of a hero on the /agents page.
    { href: "/chat2mnemo", label: "Finding Mnemo", ai: true },
  ].filter((link) => canUseAi || !link.ai)

  return (
    <header id="app-navbar" className="bg-base-100/90 text-base-content fixed top-0 left-0 right-0 z-30 flex h-16 w-full backdrop-blur border-b border-base-300">
      <nav className="navbar w-full py-0 px-4">

        {/* Left: brand + nav links */}
        <div className="flex flex-1 items-center gap-2">

          {/* Brand */}
          <Link id="lnkHome" href={dashboardsOnly ? "/view" : "/"} className="flex items-center gap-2 shrink-0 no-underline text-base-content">
            <span className="logo-lg flex items-center gap-1">
              <span
              className="text-3xl tracking-tight"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontWeight: 700, lineHeight: 1 }}
            >
              <span style={{ fontStyle: "italic", color: "currentColor" }}>Data</span>
              <span style={{ fontStyle: "normal", color: "#d18361" }}>Pallas</span>
            </span>
              <BrandLogo />
            </span>
          </Link>

          {/* Desktop nav links */}
          {!needsSignIn && !dashboardsOnly && (
          <ul className="menu menu-horizontal px-1 hidden md:flex">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  id={`lnkMenu-${link.href.slice(1)}`}
                  href={link.href}
                  className={isActive(link.href) ? 'menu-active' : ''}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          )}
        </div>

        {/* Right: support email, Plans, one menu (administration, theme, sign out) */}
        <div className="flex items-center gap-1">

          {/* Support email */}
          <a id="lnkSupportEmail" href="mailto:support@datapallas.com" className="btn btn-ghost btn-sm normal-case gap-1">
            <IconEmail />
            support@datapallas.com
          </a>

          {/* Plans (P anywhere): the Agora window, on Athena's tab first; its tabs hold the agents' boards and the Plans. */}
          {!needsSignIn && !dashboardsOnly && canUseAi && (
            <button
              id="navbar-hub-window-button"
              type="button"
              onClick={() => openHubWindow()}
              className="btn btn-ghost btn-sm normal-case gap-1"
              title="The agents' boards and plans (P)"
              aria-keyshortcuts="P"
            >
              Plans <kbd className="kbd kbd-xs">P</kbd>
            </button>
          )}

          {/* Which dashboard is on screen — the viewer's whole navigation, next to their name.
              Its own Suspense boundary because it reads the query string, which is what tells it
              which entry is the current one. */}
          {dashboardsOnly && (
            <Suspense fallback={null}>
              <DashboardSwitcher />
            </Suspense>
          )}

          {/* One menu for what is used rarely: the administration (Team & AI Settings, Agents Events & Debug), the theme, signing out.
              Its button shows the user's name (#userMenu); none on the desktop, where there is nobody to name: a gear. */}
          <div className="relative">
            <div id={username ? "userMenu" : undefined} className="inline-flex">
              <button
                id={admin ? "navbar-settings-button" : undefined}
                type="button"
                onClick={() => { setThemeOpen(false); setShowSettings(!showSettings) }}
                className="btn btn-ghost btn-sm normal-case gap-2"
                aria-label={username ? undefined : "Settings"}
                aria-expanded={showSettings}
              >
                {username ? <>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 shrink-0">
                    <path d="M12 2a5 5 0 100 10 5 5 0 000-10zm0 12c-4.418 0-8 2.239-8 5v1h16v-1c0-2.761-3.582-5-8-5z" />
                  </svg>
                  <span className="truncate max-w-32">{username}</span>
                </> : <IconSettings />}
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-60" aria-hidden="true">
                  <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                </svg>
              </button>
            </div>

            {showSettings && (
              <>
                {/* Click-outside overlay */}
                <div className="fixed inset-0 z-30" onClick={() => setShowSettings(false)} />

                <div id="settings-dropdown" className="absolute right-0 top-full mt-1 z-40 w-64 max-h-[80vh] overflow-y-auto bg-base-100 border border-base-300 rounded-box shadow-lg py-2">
                  {roleLabel && (
                    <div className="px-4 pt-1 pb-2 text-xs text-base-content/60"><span id="userMenuRoles">{roleLabel}</span></div>
                  )}
                  {admin && <>
                    <div className="px-4 py-2">
                      <span className="text-xs font-semibold text-base-content/60 uppercase tracking-wider">Administration</span>
                    </div>
                    <button
                      id="settings-team-ai-button"
                      type="button"
                      onClick={() => { setShowSettings(false); openTeamSettings("providers") }}
                      className="w-full text-left px-4 py-2 text-sm text-base-content hover:bg-base-200 transition-colors flex items-center gap-3"
                    >
                      <IconSettings className="w-4 h-4 text-base-content/60" />
                      Team &amp; AI Settings
                    </button>
                    {GEAR_ITEMS.map((item) => (
                      <Link
                        key={item.id}
                        id={item.id}
                        href={item.href}
                        onClick={() => setShowSettings(false)}
                        className="w-full text-left px-4 py-2 text-sm text-base-content hover:bg-base-200 transition-colors flex items-center gap-3"
                      >
                        <IconSettings className="w-4 h-4 text-base-content/60" />
                        {item.label}
                      </Link>
                    ))}
                    <div className="my-1 border-t border-base-300" role="separator" />
                  </>}

                  {/* The 35 daisyUI themes, opened in place */}
                  <button id="btnChangeSkin" type="button" className="w-full text-left px-4 py-2 text-sm text-base-content hover:bg-base-200 transition-colors flex items-center gap-3" aria-expanded={themeOpen}
                    onClick={() => { setCurrentTheme(document.documentElement.getAttribute('data-theme') || 'dark'); setThemeOpen(!themeOpen) }}>
                    <div id="themeSwatchTrigger" data-theme={currentTheme || undefined} style={{display:'inline-grid',gridTemplateColumns:'4px 4px',gridTemplateRows:'4px 4px',gap:'2px',padding:'2px',borderRadius:'3px',border:'1px solid var(--color-base-300)',backgroundColor:'var(--color-base-100)',flexShrink:0}}><div style={{backgroundColor:'var(--color-base-content)',borderRadius:'50%'}}></div><div style={{backgroundColor:'var(--color-primary)',borderRadius:'50%'}}></div><div style={{backgroundColor:'var(--color-secondary)',borderRadius:'50%'}}></div><div style={{backgroundColor:'var(--color-accent)',borderRadius:'50%'}}></div></div>
                    Theme
                    <span className="ml-auto text-xs text-base-content/50">{DAISY_THEMES.length} themes {themeOpen ? "▴" : "▾"}</span>
                  </button>
                  {themeOpen && (
                    <ul id="daisyThemePickerList" className="max-h-[50vh] overflow-y-auto px-2 pb-1">
                      {DAISY_THEMES.map((t) => (
                        <li key={t}>
                          <button
                            type="button"
                            id={`theme-${t}`}
                            onClick={() => { setTheme(t); setCurrentTheme(t) }}
                            className="gap-3 px-2 py-1.5 rounded cursor-pointer flex items-center w-full text-sm hover:bg-base-200"
                          >
                            <div data-theme={t} style={{display:'inline-grid',gridTemplateColumns:'4px 4px',gridTemplateRows:'4px 4px',gap:'2px',padding:'2px',borderRadius:'3px',border:'1px solid var(--color-base-300)',backgroundColor:'var(--color-base-100)',flexShrink:0}}><div style={{backgroundColor:'var(--color-base-content)',borderRadius:'50%'}}></div><div style={{backgroundColor:'var(--color-primary)',borderRadius:'50%'}}></div><div style={{backgroundColor:'var(--color-secondary)',borderRadius:'50%'}}></div><div style={{backgroundColor:'var(--color-accent)',borderRadius:'50%'}}></div></div>
                            <div className="w-32 truncate capitalize text-left">{t}</div>
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"
                                 className="h-3 w-3 shrink-0 theme-checkmark" data-theme-name={t} style={{ visibility: t === currentTheme ? "visible" : "hidden" }}>
                              <path d="M20.285 2l-11.285 11.567-5.286-5.011-3.714 3.716 9 8.728 15-15.285z"/>
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Signing out is through the proxy, so the backend clears the very session the browser holds (DataPallas's own).
                      None on the desktop: nothing to sign out of. */}
                  {username && <>
                    <div className="my-1 border-t border-base-300" role="separator" />
                    <button id="btnLogout" type="button" className="w-full text-left px-4 py-2 text-sm text-base-content hover:bg-base-200 transition-colors flex items-center gap-3"
                      onClick={async () => {
                        await logOut()
                        window.location.reload()
                      }}>
                      Sign Out
                    </button>
                  </>}
                </div>
              </>
            )}
          </div>

          {/* Mobile menu button — nothing to open for a viewer, whose menu would be empty. */}
          {!dashboardsOnly && (
          <button
            id="btnToggleMenu"
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="btn btn-square btn-ghost md:hidden"
            aria-label="Toggle menu"
          >
            {isOpen ? <IconXMark /> : <IconHamburger />}
          </button>
          )}
        </div>
      </nav>

      {/* Mobile Navigation */}
      {isOpen && !dashboardsOnly && (
        <div className="md:hidden absolute top-16 left-0 right-0 border-t border-base-300 bg-base-100 z-50">
          <ul className="menu w-full p-2">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  id={`lnkSmallMenu-${link.href.slice(1)}`}
                  href={link.href}
                  onClick={() => setIsOpen(false)}
                  className={isActive(link.href) ? 'menu-active' : ''}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  )
}
