import {DeveloperFeatures} from "@/components/developer-features"
import {ConstructionNotice} from "@/components/construction-notice"
import {WelcomeHero} from "@/components/welcome-hero"
import "./home-page.css"

export function HomePage() {
    return (
        <div className="devhub-landing">
            <WelcomeHero/>
            <DeveloperFeatures/>
            <ConstructionNotice/>
        </div>
    )
}
