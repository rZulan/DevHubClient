import {Button} from "@/components/ui/button"
import {Separator} from "@/components/ui/separator"
import {desktopAuthorizePath} from "@/features/auth/desktop-sign-in"
import {isOAuthProviderEnabled, oauthProviders, oauthProviderUrl} from "@/features/auth/oauth-providers"

export function OAuthProviderButtons({intent, returnToDesktop = false}: {intent: "login" | "register"; returnToDesktop?: boolean}) {
    const returnUrl = returnToDesktop ? desktopAuthorizePath : intent === "login" ? "/workshop" : "/account/profile"
    return (
        <div className="space-y-4">
            <div className="relative">
                <Separator/>
                <span
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-3 text-xs text-muted-foreground">
          Or continue with
        </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
                {oauthProviders.map(({id, label, Icon}) => {
                    const href = oauthProviderUrl(id, intent, returnUrl)

                    return isOAuthProviderEnabled(id) ? (
                        <Button asChild key={id} variant="outline">
                            <a href={href}>
                                <Icon/>
                                <span className="sr-only sm:not-sr-only">{label}</span>
                            </a>
                        </Button>
                    ) : (
                        <Button
                            disabled
                            key={id}
                            title={`${label} authentication requires backend configuration`}
                            type="button"
                            variant="outline"
                        >
                            <Icon/>
                            <span className="sr-only sm:not-sr-only">{label}</span>
                        </Button>
                    )
                })}
            </div>
            {!oauthProviders.some(({id}) => isOAuthProviderEnabled(id)) && (
                <p className="text-center text-xs text-muted-foreground">
                    Social sign-in will activate after the backend providers are configured.
                </p>
            )}
        </div>
    )
}
