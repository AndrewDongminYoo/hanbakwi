# Tab Icons and Unread Notifications Implementation Plan

> **For agentic workers:** Implement this plan task-by-task; `/pr-loop <this file>` takes it from brief to PR. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every tab of the app has an icon and a label, and a bell at the top of the tab screens shows a mark while a notification is unread and opens the list, which clears the mark.

**Architecture:** The server keeps one number for each member: the ID of the newest notification that the member saw. `GET /me` returns the count above it, and the list screen reports the newest ID that it really showed. The bell loads the member again while its tab is open, so that the mark appears without a restart.

**Tech Stack:** TypeScript, Node 24 (`node:sqlite`, `node:test`), Next.js 16, Expo 58. One new dependency in the app: `@react-native-vector-icons/ionicons`.

**Spec:** issue #17

## Scope

One pull request. Its body says `Closes #17`. The check on a physical phone stays in #6 and #11.

## Decisions

The issue leaves these open **(call)**:

- **Icons come from `@react-native-vector-icons/ionicons`.** The Expo docs say that `@expo/vector-icons` will be deprecated and name this family as the replacement. The package loads its font (390 KB) through `expo-font`, which `expo` already contains, so an existing development build keeps working. `expo-symbols` and `react-native-svg` have native code and need a new build. Plain views, as in `Donut.tsx`, are not enough for six recognizable icons.
- **One marker for each member, not a read time for each notification.** The issue clears everything at once.
- **The marker is an ID, not a time.** A refund of a Cupid and the release of results write a notification with an earlier `created_at`, so a time could count a new one as read.
- **The app sends the newest ID that it showed.** A notification that arrives between the load and the report stays unread.
- **The bell shows a dot, not a number.** The screen reader says the number.
- **The bell is hidden without a member.** There is nothing to show.
- **The list moves out of the "마이" tab** to its own screen. The consent "혜택 알림 받기" stays there, because the text of every offer names that place.
- **The web site does not change.** Its "마이" page still shows the list and never clears the mark: a render of a page must not write, and Next.js can render a page before the member opens it.
- **A tapped push does not clear the mark.** Only the list does, as the issue says.
- **The font of the tab labels does not grow with the system setting.** The bar has a fixed height and would cut the text. This is already so on iOS, and it is new on Android.

## Global Constraints

- Rules live in `packages/domain` and do no I/O.
- Text for users is Korean in the existing tone. Code, comments and documents are English.
- Raise `SCHEMA_VERSION` to 8. There are no migrations, so an old local database needs `reset-data`.
- Before each commit, run `trunk fmt <changed files>` and `trunk check --no-fix <changed files>`.

## Review Focus

1. A notification arrives while the list is open or is loading: it is shown before it counts as read. (Tasks 1 and 3)
2. A slow answer to an earlier `GET /me` arrives after the list cleared the mark: the mark does not come back. (Task 2)
3. The report of the list is lost: the mark stays, and the open list reports again. (Task 3)
4. Another member signs in on the same phone: the state of the previous one does not appear, and a late report changes nothing for the new one. (Tasks 1 and 2)
5. The app sits on one tab or in the background while results open: the mark appears within 30 seconds, or at the return. (Task 2)

## Files

| File                                                         | Responsibility                                   |
| ------------------------------------------------------------ | ------------------------------------------------ |
| `packages/domain/src/api.ts`, `labels.ts`                    | `Me.unread`, client method, label of the bell    |
| `packages/domain/test/domain.test.ts`                        | Test of the label                                |
| `apps/web/src/server/db.ts`, `service.ts`, `router.ts`       | Schema version 8, count, marker, route           |
| `apps/web/test/notifications.test.ts` (new)                  | Tests of the unread state                        |
| `apps/mobile/src/lib/session.tsx`                            | Order of the answers about the member            |
| `apps/mobile/src/lib/useFreshMember.ts` (new)                | Loads the member while a screen is open          |
| `apps/mobile/src/components/TopBar.tsx` (new)                | Content of the top row, and the bell             |
| `apps/mobile/src/app/notifications.tsx` (new), `_layout.tsx` | List, title                                      |
| `apps/mobile/src/app/(tabs)/*.tsx`                           | Icons, top row, list removed from the "마이" tab |
| `apps/mobile/package.json`, `pnpm-lock.yaml`                 | Icon package                                     |

---

### Task 1: Unread state on the server

**Interfaces:**

- `Me` gets `unread: number`, the count of all unread notifications, also of those beyond the 30 in the list.
- Client: `seeNotifications(lastId: number)` sends `POST /notifications/seen` with `{ lastId }` and returns `{ ok: true }`. This method and `me` use `DAY_TIMEOUT`, because screens now ask for them again and again, and a silent network would stop the loop.
- `service.ts`: `seeNotifications(db: Db, user: User, lastId: number): void`
- `labels.ts`: `notificationsLabel(unread: number): string`

**Schema:** `users` gets `seen_notification INTEGER NOT NULL DEFAULT 0`.

No code deletes a notification, so the IDs only grow. The new marker is the higher one of the old marker and the highest ID of this member that is not above `lastId`:

```sql
UPDATE users SET seen_notification = max(seen_notification, coalesce(
  (SELECT max(id) FROM notifications WHERE user_id = users.id AND id <= ?), 0)) WHERE id = ?
```

The inner query stops a wrong `lastId` from hiding notifications that do not exist yet.

- [ ] **Step 1:** Write `apps/web/test/notifications.test.ts` with `app()` from `test/app.ts` and `notify` from `service.ts`. `m.unread` is from `a.me(token)`:
  - "a notification is unread until the list is seen": a new member has 0. After two, `unread` is 2. After `seen` with the newest ID it is 0. After a third one it is 1.
  - "a notification that the list did not show stays unread": load, add another one, send the ID of the loaded one. `unread` is 1.
  - "a late report never brings a notification back": send the newest ID and then an older one. `unread` is 0.
  - "a notification with an earlier time is still new": send the newest ID, then add one with `createdAt` before it. `unread` is 1.
  - "a wrong ID hides nothing that comes later": send `Number.MAX_SAFE_INTEGER`, then add one. `unread` is 1. The same after the ID of a newer notification of another member, whose own `unread` does not change.
  - "the count covers more than the list": 31 notifications give `unread` 31 and a list of 30. After the first ID of the list, it is 0.
  - "the report needs a member and a number": 401 without a token, 400 for `{}` and for `{ lastId: "1" }`.
- [ ] **Step 2:** In `domain.test.ts`, test `notificationsLabel`: 0 gives "알림", and 3 gives "알림, 읽지 않은 알림 3개".
- [ ] **Step 3:** Run `pnpm --filter @hanbakwi/domain test` and `pnpm --filter @hanbakwi/web test` separately, because `pnpm test` stops at the first package that fails. Expected: all of `domain.test.ts` fails because of the missing export, and in `apps/web` only `notifications.test.ts` fails.
- [ ] **Step 4:** Implement. The route is a `POST` that uses `member(c)` and `amount(c.body.lastId)` and returns `done`.
- [ ] **Step 5:** Run `pnpm test` and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit `feat: keep the unread state of notifications`.

### Task 2: Icons and the bell

**Interfaces:**

- `useFreshMember(): string | null` returns the message of the last failed load, or null after a success.
- `TopBar({ children }: { children?: ReactNode })` is a row with the children, which take the free width, and the bell.

- [ ] **Step 1:** Run `pnpm --filter @hanbakwi/mobile add @react-native-vector-icons/ionicons`. It writes `^14.0.3`. The config plugin of the package is only for its `/static` import, so do not add it.
- [ ] **Step 2:** In `(tabs)/_layout.tsx`, add the icon to each entry of `TABS`: `home`, `search`, `heart`, `star`, `person`. The selected tab uses this name, and the others use it with `-outline`. The package hides an icon without a label from the screen reader.
  - Set `tabBarLabelPosition: "below-icon"`, `tabBarIconStyle: { height: 24 }`, an icon size of 22, `tabBarLabelStyle: { fontSize: 11, fontWeight: "700", lineHeight: 14 }` and `tabBarAllowFontScaling: false`. With the default sizes, the bar of 49 points cuts the bottom of the Korean labels.
- [ ] **Step 3:** In `session.tsx`, number the requests of `refresh` when they are sent. An answer counts only when no answer to a later request was shown before it. The existing checks of the token and of `ended` stay.
  - In `apply/[scheduleId].tsx`, `pay` ignores an error of its `refresh` after the order. Today such an error looks like a failed payment, and the new timeout would make it more frequent.
- [ ] **Step 4:** Add `useFreshMember`. While the screen has the focus and `isActive()` is true, it calls `refresh` at once and again 30 seconds after each answer or error. It stops in the background and starts again at the return, with the same `run` counter as the loop in `useCupids.ts`. Do not change `usePoll.ts`.
- [ ] **Step 5:** Add `TopBar.tsx`. The bell calls `useFreshMember` and is null without a member. It is a `Pressable` of 44 × 44 points with `accessibilityRole="button"` and `accessibilityLabel={notificationsLabel(me.unread)}`, and it opens `/notifications`. The icon is `notifications-outline`, size 24, in `colors.ink`. While `unread` is above 0, a round view of 10 points in `colors.warn` with a white border of 2 points lies on its top right corner.
- [ ] **Step 6:** Put the first element of each tab screen into `TopBar`: the brand in `index.tsx`, the filter button in `explore.tsx`, the `h1` in `matching.tsx` and `recommend.tsx`, and the view with the name in `my.tsx`. `SignInGate` stays as it is.
- [ ] **Step 7:** Run `pnpm typecheck`. Expected: PASS. A new worktree has no generated route types, so the check accepts `/notifications` before Task 3. If `apps/mobile/.expo/types/router.d.ts` exists, it can be old: start Expo once to write it again. Commit `feat(mobile): add tab icons and a notification button`.

### Task 3: The list

**Interfaces:** Consumes `useFreshMember`, `Me.unread` and `api.seeNotifications`.

- [ ] **Step 1:** Add `app/notifications.tsx` with `SignInGate title="알림"`, and `<Stack.Screen name="notifications" options={{ title: "알림" }} />` in `_layout.tsx`. Move the list from `my.tsx` without a change of its rows, its links or "새로운 알림이 없어요." An error of `useFreshMember` is shown above the list, which stays visible.
- [ ] **Step 2:** Report what the list shows. In a `useFocusEffect` that depends on `me`, when `me.unread` is above 0 and the app is active, send the ID of the first entry.
  - Call `refresh` only after the report succeeded, also when the screen lost the focus in the meantime, so that the dot is gone after a quick return.
  - After a failed report, do nothing. `me` is a new object after each load, so the next load of `useFreshMember` runs the effect again. A `refresh` here would start the next report at once, in a loop without a pause.
- [ ] **Step 3:** In `my.tsx`, remove the list and what only it used. The `refresh` in the focus effect stays, because it shows the error of the load. The heading "알림" and the consent stay. The sentence about the phone setting becomes "휴대폰 알림이 꺼져 있어서, 할인 소식은 알림 목록에서만 볼 수 있어요."
- [ ] **Step 4:** Run `pnpm typecheck`. Expected: PASS. Commit `feat(mobile): move the notifications to their own screen`.

### Task 4: Checks

- [ ] **Step 1:** Run `pnpm typecheck`, `pnpm test`, `pnpm build`, the app bundle for iOS and Android as in `.github/workflows/ci.yml`, and `trunk check --all --no-fix --ci`. Expected: all exit with 0.
- [ ] **Step 2:** In the browser preview at a width of 360 points, with a new database and one member:
  - Every tab has an icon and a label that is not cut, and the tab still has its name in the accessibility tree.
  - Insert a notification into the database while a tab is open. The dot appears within 30 seconds, and the name of the button is "알림, 읽지 않은 알림 1개".
  - Open the list and go back. The dot is gone, and the name is "알림".
  - Insert one while the list is open. It appears in the list, and there is no dot after the return.
  - Block `POST /notifications/seen`, open the list and go back. The dot stays, and the open list sends one report for each load, not more. Allow it, and open the list again. The dot goes away.
  - Delay one `GET /me` until after the list was seen. The dot does not come back.
  - Let one `GET /me` hang. The next one follows after the timeout and the pause.
  - Sign out and sign in as another member. There is no dot, and signed-out tabs have no bell.
- [ ] **Step 3:** On an iOS simulator that is already booted, if the load of the computer allows it, check the icons, the labels above the home indicator and the label of the bell with `axe describe-ui`. Otherwise, say in the pull request that this was not checked.

## Correction, 2026-12-31

Task 1 gives `me` the time limit `DAY_TIMEOUT` for every caller. Only the loop in `useFreshMember` has it now, through `api.me(true)` and `refresh(true)`.
A sign-in loads the member after the server used up the code. With the limit, a slow answer looked like a failed sign-in, and the next try failed because the code was gone.
The code of an invitation and the consent in the "마이" tab also load the member after a completed change.

The schema also gets an index on `notifications (user_id, id)`, because every open tab now asks for the count every 30 seconds.
The list does not send a report again while the same one is on its way or after it arrived. Only a failed report is sent again.
