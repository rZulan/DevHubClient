import {isTauri} from "@tauri-apps/api/core"
import {type FormEvent, useState} from "react"
import {AlertCircle, LoaderCircle} from "lucide-react"
import {Link, useLocation, useNavigate} from "react-router-dom"

import {useAppDispatch} from "@/app/hooks"
import {Alert, AlertDescription} from "@/components/ui/alert"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardFooter, CardHeader, CardTitle,} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {OAuthProviderButtons} from "@/components/oauth-provider-buttons"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {authRedirectPath} from "@/features/auth/auth-redirect"
import {acceptAuthentication} from "@/features/auth/auth-session"
import {desktopAuthorizePath} from "@/features/auth/desktop-sign-in"
import {DesktopSignInCard} from "@/pages/auth/desktop-sign-in-card"
import {useLoginMutation} from "@/services/api"

export function LoginPage() {
    return isTauri() ? <DesktopSignInCard/> : <BrowserLoginPage/>
}

function BrowserLoginPage() {
    const dispatch = useAppDispatch()
    const location = useLocation()
    const navigate = useNavigate()
    const [login, {isLoading}] = useLoginMutation()
    const [errorMessage, setErrorMessage] = useState<string | null>(() =>
        getOAuthErrorMessage(location.search),
    )

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setErrorMessage(null)

        const formData = new FormData(event.currentTarget)

        try {
            const response = await login({
                email: String(formData.get("email")),
                password: String(formData.get("password")),
            }).unwrap()

            acceptAuthentication(dispatch, response)
            navigate(authRedirectPath(location.search, "/workshop"), {replace: true})
        } catch (error) {
            setErrorMessage(getApiErrorMessage(error))
        }
    }

    return (
        <Card className="mx-auto max-w-md">
            <CardHeader>
                <CardTitle className="text-2xl">Welcome back</CardTitle>
            </CardHeader>
            <form onSubmit={handleSubmit}>
                <CardContent className="space-y-5">
                    {errorMessage && (
                        <Alert variant="destructive">
                            <AlertCircle/>
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="email">Email</Label>
                        <Input
                            autoComplete="email"
                            id="email"
                            name="email"
                            placeholder="you@example.com"
                            required
                            type="email"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="password">Password</Label>
                        <Input
                            autoComplete="current-password"
                            id="password"
                            name="password"
                            required
                            type="password"
                        />
                    </div>
                    <OAuthProviderButtons intent="login" returnToDesktop={authRedirectPath(location.search, "") === desktopAuthorizePath}/>
                </CardContent>
                <CardFooter className="mt-6 flex-col gap-4">
                    <Button className="w-full" disabled={isLoading} type="submit">
                        {isLoading && <LoaderCircle className="animate-spin"/>}
                        Log in
                    </Button>
                    <p className="text-sm text-muted-foreground">
                        New to Zhimera?{" "}
                        <Link className="font-medium text-foreground underline underline-offset-4"
                              to={`/register${location.search}`}>
                            Create an account
                        </Link>
                    </p>
                </CardFooter>
            </form>
        </Card>
    )
}

function getOAuthErrorMessage(search: string) {
    const error = new URLSearchParams(search).get("oauthError")

    switch (error) {
        case "Authentication.ExistingAccountMustBeLinked":
            return "An account already uses this email. Log in with your password, then connect this provider from Account settings."
        case "Authentication.ExternalAccountAlreadyLinked":
            return "This provider account is already linked to another Zhimera account."
        case "provider_rejected":
            return "The provider canceled or rejected the sign-in request."
        case "verified_email_required":
            return "Zhimera requires a verified email address from the provider."
        case "external_authentication_failed":
            return "The provider sign-in could not be completed. Please try again."
        case "linking_session_expired":
            return "Your Zhimera session expired while linking the provider. Log in and try again."
        case null:
            return null
        default:
            return "The provider sign-in could not be completed. Please try again or use your password."
    }
}
