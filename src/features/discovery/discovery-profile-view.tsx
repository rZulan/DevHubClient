import {ArrowUpRight, X} from "lucide-react"
import type {CSSProperties} from "react"
import {Link} from "react-router-dom"

import type {DiscoveryProfile} from "./discovery-api"
import "./discovery-profile.css"

export const discoveryAccents = [
    {value: "cyan", label: "Cyan", color: "#67e8f9"},
    {value: "violet", label: "Violet", color: "#c4b5fd"},
    {value: "mint", label: "Mint", color: "#6ee7b7"},
    {value: "amber", label: "Amber", color: "#fcd34d"},
    {value: "rose", label: "Rose", color: "#fda4af"},
] as const

export function getDiscoveryAccent(accent?: string | null) {
    return discoveryAccents.find(option => option.value === accent) ?? discoveryAccents[0]
}

export function getDiscoveryDisplayName(profile: DiscoveryProfile) {
    return profile.displayName?.trim() || `${profile.firstName} ${profile.lastName}`.trim() || profile.username
}

export function DiscoveryMiniProfile({profile, onDismiss}: {profile: DiscoveryProfile; onDismiss?: () => void}) {
    const name = getDiscoveryDisplayName(profile)
    const accent = getDiscoveryAccent(profile.accent)

    return <div className="discovery-profile" data-discovery-accent={accent.value}
        style={{"--discovery-profile-accent": accent.color} as CSSProperties}>
        <div className="discovery-profile-rail discovery-profile-rail-top"/>
        <div className="discovery-profile-screen">
            {onDismiss && <button type="button" aria-label="Close mini profile" className="discovery-profile-close" onClick={onDismiss}>
                <X aria-hidden="true"/>
            </button>}
            <div className="discovery-profile-status">
                <span className="truncate">{profile.headline?.trim() || "Traveler"}</span>
            </div>
            <p className="discovery-profile-name">{name}</p>
            <p className="discovery-profile-handle truncate">@{profile.username}</p>
            {onDismiss && <Link aria-label={`Visit ${name}'s profile`} className="discovery-profile-visit"
                to={`/users/${encodeURIComponent(profile.username)}`}>
                Visit profile <ArrowUpRight aria-hidden="true"/>
            </Link>}
        </div>
        <div className="discovery-profile-rail discovery-profile-rail-bottom"/>
    </div>
}
