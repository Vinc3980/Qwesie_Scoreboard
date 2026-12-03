# UI Layout Rules

## Forms
- **No forms in side columns.** Register/edit forms must not sit in a narrow right column beside a list.
- **Players**: use a centered modal for register and edit.
- **Teams / Competitions / complex entities**: use dedicated full pages (`/teams/new`, `/teams/:id/edit`, `/competitions/new`, `/competitions/:id/edit`) with a single-column layout of collapsible sections.
- **Sticky action bar**: form pages have a sticky Save/Cancel bar at the bottom. Show unsaved-changes state and guard navigation when dirty.
- **Back to list**: form pages include a clear Back to list action.

## Lists & tables
- Primary lists/tables use full width. Do not reserve a third column for an always-present form.
- Filters live above the list; keep them compact and use dropdowns/pickers/chips instead of comma-separated text.

## Sections
- Group form fields into collapsible sections (Details, Media, Colors & branding, Players/import, Competitions/enrollments etc.).
- Default-open the primary section; secondary sections can default collapsed.

## Modal vs page
- **Modal**: small, focused create/edit with few fields (e.g., player, quick confirm, inline add).
- **Page**: complex entities with multiple sections, media, imports, or relationships (e.g., team, competition, settings-heavy objects).

## Height / responsiveness
- Avoid making pages very long by stacking all fields; use collapsible sections.
- No horizontal scrolling at 1366x768. Test at 1366x768 and 1920x1080.
- Monitor/preview surfaces keep aspect ratio (16:9) and cap height (e.g., max ~40vh) so controls remain visible.
