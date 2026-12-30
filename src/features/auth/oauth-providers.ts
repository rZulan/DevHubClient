import type {ComponentType, SVGProps} from "react"

import type {ExternalProvider} from "@/features/auth/auth-types"
import {GitHubIcon, GoogleIcon} from "@/features/auth/oauth-provider-icons"

export const oauthProviders = [
    {id: "google", label: "Google", Icon: GoogleIcon, enabled: import.meta.env.VITE_OAUTH_GOOGLE_ENABLED !== "false"},
    {id: "github", label: "GitHub", Icon: GitHubIcon, enabled: import.meta.env.VITE_OAUTH_GITHUB_ENABLED !== "false"},
] satisfies Array<{
    id: ExternalProvider
    label: string
    Icon: ComponentType<SVGProps<SVGSVGElement>>
    enabled: boolean
}>

const isOAuthEnabled = import.meta.env.VITE_OAUTH_ENABLED === "true"

export function isOAuthProviderEnabled(provider: ExternalProvider) {
    return isOAuthEnabled && oauthProviders.some(({id, enabled}) => id === provider && enabled)
}

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api"
export const oauthApiBaseUrl =
    import.meta.env.VITE_OAUTH_API_BASE_URL ?? apiBaseUrl

export function oauthProviderUrl(provider: ExternalProvider, intent: "login" | "register", returnUrl: string) {
    return `${oauthApiBaseUrl}/auth/external/${provider}?${new URLSearchParams({intent, returnUrl})}`
}
