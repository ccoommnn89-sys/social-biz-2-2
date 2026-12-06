<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- App shell (sidebar, mobile drawer, role switcher) lives in src/components/app/app-shell.tsx and wraps <Outlet /> in __root.tsx; why: one layout for every page.
- UI is Arabic RTL (dir="rtl" on html); use logical classes (ps/pe/start/end); why: matches v1 visual reference.
- All demo content comes from src/lib/demo-data.ts; why: keeps sample data in one place until real integrations exist.
- Role (manager/supervisor/agent) is loaded from the authenticated user's `company_members` membership through `src/lib/auth.tsx` and exposed by `src/lib/role.tsx`. The UI role is for presentation only: every privileged operation must also be enforced by Supabase RLS policies or server-side RPC/Edge Function checks; never treat hidden UI controls as authorization.
- Each page sets its title via pageHead() from src/lib/seo.ts.