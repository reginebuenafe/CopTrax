import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export default function ProtectedRoute({ children, allowedRoles, redirectTo = "/login" }) {
  const { session, role, accountStatus, isLoading, sessionExpired, sessionEndReason, profile, profileError, retryProfile } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream">
        <div className="w-8 h-8 border-4 border-green-dark border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!session) {
    // Distinguish between "never logged in" and "session was terminated"
    const loginUrl = sessionExpired
      ? `${redirectTo}?reason=${sessionEndReason === "idle" ? "inactive" : "expired"}`
      : redirectTo;
    return <Navigate to={loginUrl} replace />;
  }

  // The profile could not be loaded because of a temporary problem. This is not
  // an authorization failure, so offer a retry instead of "Unauthorized".
  if (!profile && profileError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream px-4">
        <div className="max-w-sm w-full rounded-xl border border-beige-dark/40 bg-white p-6 text-center">
          <h2 className="text-lg font-bold text-brown-dark mb-2">Connection problem</h2>
          <p className="text-sm text-brown-light mb-5">We could not load your account details. Check your connection and try again.</p>
          <button type="button" onClick={retryProfile}
            className="w-full rounded-xl bg-green-dark py-2.5 text-sm font-bold text-white hover:bg-green-dark/90">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (accountStatus === "Pending")  return <Navigate to="/pending-approval" replace />;
  if (accountStatus === "Rejected") return <Navigate to="/login?reason=rejected" replace />;
  if (accountStatus === "Deleted")  return <Navigate to="/login?reason=deleted" replace />;

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
