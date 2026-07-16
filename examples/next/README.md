# Next.js App Router Integration

Run the BeforeUsersDo server, then create a review whose `target_url` points to the Next.js preview.

Store the returned credentials in `.env.local`:

```env
NEXT_PUBLIC_BEFOREUSERSDO_API=http://127.0.0.1:8788
NEXT_PUBLIC_BEFOREUSERSDO_SESSION=bud_...
NEXT_PUBLIC_BEFOREUSERSDO_TOKEN=beforeusersdo_review_...
NEXT_PUBLIC_BEFOREUSERSDO_ENABLED=true
```

Render `BeforeUsersDoScript` from the root layout in development or preview environments. The component returns `null` unless `NEXT_PUBLIC_BEFOREUSERSDO_ENABLED` is exactly `true`.

```jsx
import { BeforeUsersDoScript } from "../examples/next/BeforeUsersDoScript";

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <BeforeUsersDoScript />
      </body>
    </html>
  );
}
```

Public Next.js variables are included in the browser bundle. Use only short-lived preview review tokens and never deploy them to a public production build.
