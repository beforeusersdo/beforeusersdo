import Script from "next/script";

export function BeforeUsersDoScript() {
  if (process.env.NEXT_PUBLIC_BEFOREUSERSDO_ENABLED !== "true") return null;
  const apiBase = process.env.NEXT_PUBLIC_BEFOREUSERSDO_API;
  const sessionId = process.env.NEXT_PUBLIC_BEFOREUSERSDO_SESSION;
  const token = process.env.NEXT_PUBLIC_BEFOREUSERSDO_TOKEN;
  if (!apiBase || !sessionId || !token) return null;

  return (
    <Script
      src={`${apiBase.replace(/\/$/, "")}/widget.js`}
      data-beforeusersdo-api={apiBase.replace(/\/$/, "")}
      data-beforeusersdo-session={sessionId}
      data-beforeusersdo-token={token}
      strategy="afterInteractive"
    />
  );
}
