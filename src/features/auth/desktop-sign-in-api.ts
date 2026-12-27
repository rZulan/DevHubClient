import type {AuthenticationResponse} from "@/features/auth/auth-types"
import {api} from "@/services/api"

export const {useAuthorizeDesktopMutation, useExchangeDesktopMutation} = api.injectEndpoints({
    endpoints: (builder) => ({
        authorizeDesktop: builder.mutation<{code: string}, {challenge: string}>({
            query: (body) => ({url: "/auth/desktop/authorize", method: "POST", body}),
        }),
        exchangeDesktop: builder.mutation<AuthenticationResponse, {code: string; verifier: string}>({
            query: (body) => ({url: "/auth/desktop/exchange", method: "POST", body}),
            invalidatesTags: ["CurrentUser"],
        }),
    }),
})
