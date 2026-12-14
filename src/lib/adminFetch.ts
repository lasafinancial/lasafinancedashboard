import { getApiUrl } from "@/config/api";
import { auth } from "@/lib/firebase";

/** Fetches an admin-only API route, sending the signed-in user's ID token for the server to check. */
export async function adminFetch(path: string) {
    const token = await auth.currentUser?.getIdToken();
    return fetch(getApiUrl(path), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
}
