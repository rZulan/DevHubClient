import assert from "node:assert/strict"
import test from "node:test"
import {authRedirectPath} from "../src/features/auth/auth-redirect.ts"

const redirectQuery = path => new URLSearchParams({redirectTo: path}).toString()

test("sign-in preserves an internal route, query string and fragment", () => {
    const target = "/workshop/demo/todo?project=QA%20Project&todo=12#task-4"
    assert.equal(authRedirectPath(redirectQuery(target), "/workshop"), target)
})

test("sign-in and registration use their own fallback when a destination is absent or unsafe", () => {
    for (const target of ["https://example.test/path", "//example.test/path", "/\\example.test", "/\t/example.test", "/area/..//example.test", "workshop/demo"]) {
        assert.equal(authRedirectPath(redirectQuery(target), "/workshop"), "/workshop")
    }
    assert.equal(authRedirectPath("", "/account/profile"), "/account/profile")
})
