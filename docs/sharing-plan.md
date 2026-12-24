# Sharing data between users: feature plan

Drafted on 2026-12-08, reviewed and restructured the same day. Nothing here is built yet.

## Summary

1. **One household, one kitchen.** People who cook together join one household. It has one ingredient library with one set of categories, and every member edits it.
2. **Private or household.** A recipe, a shopping item and a to-do is each either private or a household one. A mark on every row shows which. You see both kinds together in one list.
3. **Reading stays yours.** People you invite can see your shelf and progress, read-only. The household plays no part in it.
4. **Recipes leave the household as copies.** A recipe goes to someone outside as a read-only link, and "Save a copy" puts it in their own library.

| Data                                  | Only you                          | Household            | Outside the household                                              |
| ------------------------------------- | --------------------------------- | -------------------- | ------------------------------------------------------------------ |
| Ingredients and categories            | No                                | Always               | No                                                                 |
| Recipes, with their history           | Yes                               | Yes, the default     | The recipe as a read-only link with "Save a copy". Not its history |
| A recipe import that is still running | Always                            | No                   | No                                                                 |
| Shopping items                        | Yes                               | Yes, the default     | No                                                                 |
| To-dos on the main list               | Yes, the default                  | Yes                  | No                                                                 |
| Extra to-do lists                     | Yes, the default                  | Yes, the whole list  | No                                                                 |
| Books, progress and stats             | Yes, until you share your reading | By invite, read-only | By invite, read-only                                               |
| Book notes, and books marked private  | Always                            | No                   | No                                                                 |
| Your name and avatar                  | No                                | Always               | The people you share reading with                                  |

Whoever can see a private or household thing can also change it. Reading and recipe links are read-only for everyone but their owner. The defaults in the table are starting values that each user can change in the settings.

## Today

- Every table has a `userId` (the Clerk user id), and every function checks that the row belongs to the caller, mostly through `requireOwned` in `convex/lib/helpers.ts`.
- Convex has no `users` table. Names and avatars exist only in Clerk.
- Ingredients and categories are per user. Recipes point at ingredient ids through `recipeIngredients`, and shopping list items point at an ingredient id too. A shopping item can't exist without an ingredient.
- Each user has exactly one shopping list.
- To-dos have a main list, which has no row, and extra named lists shown as tabs.
- The dashboard's shopping and to-do cards render the same list components as the shopping and to-do pages.
- Books and reading events are per user.
- AI features are switched on per user, through a Clerk claim.

The ingredient id is why sharing is harder than adding a "shared with" field. A recipe or shopping list shown to a user with a different ingredient library points at rows that user doesn't have.

## What popular apps do

Read from help pages and reviews, not tested by hand.

| App                                     | Model                                                                                                                                                                                                                                                                                           | What we take from it                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| AnyList                                 | Recipe sharing is all or nothing. Two accounts get one common set of recipes and one meal plan, and any change syncs to both. The help page says to use it only with your household. Lists are shared one by one, so a gift list can stay private. A single recipe goes out by email as a copy. | The household, and copies for everyone else                     |
| Mealie                                  | Households inside a group share recipes and keep their own shopping lists and meal plans.                                                                                                                                                                                                       | Recipes and shopping lists can have different sharing scopes    |
| Mela, Paprika                           | Mela shares a whole library over iCloud with no per-recipe permissions. Paprika households sign in to one account.                                                                                                                                                                              | Nobody does live per-recipe sharing across separate libraries   |
| Bring!                                  | Several shared lists, for a store, an occasion or a group of people. Invites go out as a link through any messenger.                                                                                                                                                                            | Invite by link                                                  |
| Shopping Share, OurList, Grocery Gadget | Privacy is per list. You share the main list and keep personal lists to yourself. Grocery Gadget adds a consolidated "All Lists" view.                                                                                                                                                          | A merged view is what makes separate scopes usable in the store |
| Apple Reminders                         | Sharing is per list. Every participant can add, delete and complete. Reminders in a shared list can be assigned. The Today smart list collects due reminders from all lists.                                                                                                                    | No viewer role. One view across private and shared lists        |
| Todoist                                 | Shared projects with assignees. The Today view has an assignee filter.                                                                                                                                                                                                                          | Assignment is how a merged view stays short                     |
| StoryGraph                              | Buddy reads for up to eight people on one book. Each reader picks their own edition.                                                                                                                                                                                                            | Compare progress in percent, not pages                          |

We follow these apps on the household, on copies for outsiders and on having no viewer role. We differ in one place. They keep privacy at the list level, and I found none that hides single items inside a shared list. Their lists are free text, so a second list costs them little. Our shopping list is tied to a category order and to one ingredient library, so we put the scope on the item and show one merged list.

## Household

Every user has one household and starts alone in it, so nothing changes for a solo user. A household has a name, by default "<first name>'s household".

A user is in one household at a time. Being in two would mean two ingredient libraries for one person, which brings back the mismatch the household exists to remove.

All members have the same rights over household data. The owner also invites and removes members. No viewer role.

### Joining

The owner creates an invite link. A link works once and expires after seven days. Someone who already shares a household with others has to leave it first.

When the invited user accepts, the two ingredient libraries merge:

- Ingredients match by name, ignoring case. A match keeps the household's ingredient with its notes and unit, and the joiner's recipes and shopping items are re-pointed to it. Seeded ingredients have the same names for everyone, so most of the library matches.
- Categories match by name too. A match keeps the household's emoji, color and position.
- Ingredients and categories without a match move over.

Recipes and shopping items don't merge on their own. When a household gets its second member, both people answer the same two questions once, the owner while creating the invite and the joiner on the accept screen:

- Share my recipes with the household, or keep them private. The default is share.
- Share my current shopping items, or keep them private. The default is share.

A later joiner answers them too. To-dos are never asked about, and stay private until their owner shares them.

The accept screen shows the counts before the user confirms: "12 recipes and 8 new ingredients will be added to Anna's household".

### Leaving

A member who leaves, or whom the owner removes, gets a new solo household with:

- a copy of the ingredient library and of all household recipes,
- their own private recipes, shopping items and to-dos.

Household shopping items, to-dos and to-do lists stay behind. Copying all recipes is simpler than deciding who owns which, and the data is small.

The owner can't leave while others are in the household. They hand the household to another member first.

## Private or household

Recipes, shopping items and to-dos share one set of rules. The sections after this one list only what differs per data type.

- **Scope.** A private thing is visible to its owner only. A household thing is visible to every member, and every member can edit and delete it.
- **Mark.** Every row carries a mark in the same place, a lock on a private thing and the avatar of the member who added it on a household one. No row is unmarked.
- **Scope toggle.** Every place that adds something has the same toggle between private and household. It starts at the user's default for that data type.
- **Filter.** The recipes, shopping and to-do pages get the same "All", "Household" and "Private" filter. "All" is the default. Picking one of the other two also sets the scope toggle, so new things land in the list you are looking at.
- **Changing scope.** The menu of a thing has "Make private" and "Share with household". Only the member who added a household thing can make it private, so nobody can hide another member's thing. If that member has left, it stays a household thing.
- **Solo households.** A household with one member has nobody to share with. It shows no marks, no toggle and no filter.
- **Voice commands.** A command adds with the default scope unless you name one ("add shampoo to my private list", "add call the plumber for the household"). The model sees the household's things and your private ones.
- **In the data.** Every thing keeps the id of the member who added it, and a household thing also carries the household's id. Recipes, shopping items, to-dos and to-do lists carry it themselves, and each page's query merges your private things with the household's. The "Data model" section has the tables.

### Defaults

Each user sets their own defaults on the settings page:

| New thing              | Default   |
| ---------------------- | --------- |
| Recipe                 | Household |
| Shopping item          | Household |
| To-do on the main list | Private   |
| Extra to-do list       | Private   |

The defaults are per user, not per household. What you add by default depends on your habits, and a household default would need a rule for which one wins.

### What private doesn't hide

Ingredients and categories are always shared. An ingredient created for a private recipe or a private shopping item shows up in the household's ingredient list and suggestions, and a private purchase counts in the ingredient's usage score. Notes on the item stay private.

That is enough for "my things that others don't need to see". It isn't enough for a surprise whose name gives it away. The fix, if needed, is a private shopping item with a free-text name and no ingredient, which needs the item's ingredient to become optional.

## Recipes

- The recipe form has the scope toggle. It covers recipes you type, import or save from a link.
- A running import is visible only to the member who started it.
- Making a household recipe private takes it away from the other members, so it asks for confirmation.
- The history of a household recipe gets an "edited by" name. The history of a private recipe is private with it.
- Two members who edit one recipe at the same time overwrite each other, and the last save wins. The history keeps both versions.
- A household shopping item added from a private recipe keeps its link to the recipe, but only the recipe's owner sees the link. Other members see a plain item.

### Recipe links

"Share" on a recipe creates a link. Any member can create one for a household recipe. The link opens a read-only page with the recipe as it is now, with ingredient names instead of ids. The page needs no account and doesn't show who shared it. The link stops working when someone switches it off or deletes the recipe.

A signed-in user sees "Save a copy", which runs the same path as an AI import today:

- Each ingredient name is matched against the recipient's library.
- Ingredients without a match appear in the recipe form marked as new, as they do after an import. The user can swap one for an existing ingredient before saving.
- Saving creates the new ingredients through `ingredients.quickCreate`, which picks a category with AI and falls back to "Other".

The copy is independent. Later edits on either side don't sync, and the `source` field records where it came from.

## Shopping list

Each member sees the household items and their own private items as one list, grouped by category as now. One merged list, because the category order is the order you walk the store. Two lists on two tabs would mean two passes, or a tab switch in every aisle.

- The scope toggle sits on the add field and in the recipe's "Add to shopping list" dialog. The cart button on ingredients and recipe rows adds with your default.
- Ticking a household item ticks it for everyone. Convex subscriptions already push every change to every open client, so two people in the store see each other's ticks.
- "Clear checked" and "Clear list" remove the household items and your own private items. They never touch another member's private items.
- The progress bar counts the items you can see.
- The usage score that orders ingredient suggestions counts the whole household's shopping.

### The same ingredient twice

Today a list never holds an ingredient twice. That rule stays per list, so an ingredient can be on screen once as a household item and once as your private item.

- Adding an ingredient you can already see does nothing, as now.
- If another member adds a household item for an ingredient you hold privately, you see both rows.
- Sharing a private item whose ingredient is already a household item removes the private one and keeps the household one.

## To-dos

### The main list

The main list works like the shopping list. Each member sees their own private to-dos and the household's to-dos as one list, ordered by the existing points. The points come from priority, planned date and due date, which are stored on the to-do, so two members see the household to-dos in the same order.

- The scope toggle sits on the add field and in the to-do dialog.
- A completed household to-do is completed for everyone, and it shows who completed it.

### Extra lists

An extra list has one scope for the whole list, and a to-do follows its list. An extra list is a topic ("Movies", "Garden"), and a topic belongs to one person or to everyone. The main list is the catch-all where both kinds land.

- The scope toggle is in the list's menu and in the "New list" dialog.
- The mark is on the tab, a lock on a private list and the members' avatars on a household one.
- The filter doesn't apply inside an extra list.

### Assignment, later

A household to-do can get an assignee from the household's members. The dashboard then hides to-dos assigned to someone else, which is what keeps Reminders' and Todoist's merged views short. With the household's to-dos on every member's dashboard, this is the first thing to add if the card gets too long.

## Dashboard

The shopping card and the to-dos card already render the page components, so they show the merged lists with the marks without extra work. The to-dos card shows the main list. Extra to-do lists stay off the dashboard, as today.

A "Friends" card on the dashboard, under your own "Reading now", shows the week of you and the people you follow: their current books with progress, a dot for each day of this week they read, the pages they read this week and when they last read. Whoever read last comes first. Everyone who shares with you is followed until you unfollow them on their shelf or in Settings; unfollowed people stay reachable through the picker.

## Reading

Books, progress and reading events stay per user. Nothing merges, and the household gives no access.

- "Share my reading" creates an invite link. People who accept can see your shelf.
- The share covers the whole shelf, not the books on it that day. A book you add later is visible to them without another step.
- The share is one-way. The shelf page shows "Share yours back" until you share with that person too.
- A viewer sees your books with status, progress, rating and finish date. They don't see your notes, or the reading you logged on books you mark private.
- A book can be marked private, which hides it from viewers. It is the only way to keep a book out of a share.

Where it shows:

- The dashboard row has one entry per person, with the cover and the percent read.
- A person's shelf opens as the library page in read-only mode. A searchable people picker in the header of the library and the shelf switches between your books and theirs, so it works with any number of people. Their books that you also have say "In your library" instead of "Add to my library".
- The stats page has the same picker with several people at once. One person shows their full stats. Several show a table with each person's numbers, days read this week and current books, and a chart of the books each finished over the period. It opens on you and the people you follow.
- Reading counts days read this week instead of a streak of consecutive days, against an optional weekly goal of 1 to 7 days set in Settings, so a missed day doesn't reset you to zero.
- "Add to my library" on someone's book copies the edition (title, author, cover, ISBN and the other catalog fields) into your library as not started.

Later, when you and someone whose reading you see both have the same book in progress, the book page shows their progress line next to yours, in percent, because editions differ in page count. Books match by ISBN, then by title and author.

## Settings page

One new page holds everything about sharing:

- **Household.** Name, members, the invite link, "remove" for the owner and "leave" for members.
- **Defaults.** The four default scopes.
- **Reading.** The people who see your shelf, the invite link and "stop sharing".

## Shared parts

- **User profiles.** A small `users` table with the name and avatar copied from Clerk at sign-in, plus the default scopes. Every mark and every member list reads from it.
- **Invites.** Single-use invite tokens that expire after 7 days, in two tables: `invites` for households and `readingInvites` for reading. Their routes, `/invite/<token>` and `/reading-invite/<token>`, show what you are joining and ask to confirm. Accepting needs an account.
- **Access checks.** Today's rule is "the row's `userId` is mine". The new rule for recipes, shopping and to-dos is "it carries my household's id, or it carries none and is mine". For someone's books it is "the owner shares reading with me". Each rule is one helper next to `requireOwned`, so the functions change one line each.
- **Migration.** The first visit after the release creates the user's `users` row and solo household, and moves their ingredients and categories to it (`ensureUser`, called by every mutation and by the `sync` the app runs on load). After MR 3 is deployed, run `migrations:moveShoppingItemsOffLists` once. It turns the items of today's shopping lists into private items of the list's owner and deletes the lists. Until it has run, those items don't show.
- **AI.** AI stays switched on per user. A member without it shares the household's data and still has no AI features of their own.

No notifications in this plan. Shared data updates live while the app is open, and push messages ("Anna added 3 items") are a separate feature.

## Data model

### The scope fields

Two fields decide the scope of a recipe, a to-do list and a to-do:

| Field         | Set on              | Meaning                                                          |
| ------------- | ------------------- | ---------------------------------------------------------------- |
| `userId`      | Every row, as today | The member who added it. On a private row that is also the owner |
| `householdId` | Household rows only | The household. A row without it is private                       |

"Share with household" sets `householdId`, and "Make private" clears it. `userId` never changes, so it gives the avatar on a household row and tells who may make it private.

A row is visible to me when its `householdId` is my household, or when it has none and its `userId` is mine. Both halves need an index:

- Private rows: today's `by_user` indexes gain `householdId` after `userId`, so the query can ask for "mine, with no household". Without that, a household row I added would show up twice, and would follow me out of the household when I leave.
- Household rows: a matching `by_household` index per table.

All reads go through one helper that asks both and merges, so no page writes the two queries by hand.

An earlier draft had a third field, `addedBy`, and cleared `userId` on household rows. It isn't needed. `userId` already says who added the row, and with two fields nothing has to keep "exactly one of the two is set" true.

### New tables

```ts
users: defineTable({
  userId: v.string(), // the Clerk id, as in every other table
  name: v.string(),
  imageUrl: v.optional(v.string()),
  householdId: v.id('households'), // membership. One household per user, so no members table
  // Each one unset until changed in the settings; scope = literals('private', 'household')
  defaultScopes: v.optional(v.object({
    recipe: v.optional(scope),
    shoppingItem: v.optional(scope),
    todo: v.optional(scope),
    todoList: v.optional(scope),
  })),
})
  .index('by_user', ['userId'])
  .index('by_household', ['householdId']),

households: defineTable({
  name: v.string(),
  ownerId: v.string(),
}),

invites: defineTable({
  token: v.string(),
  householdId: v.id('households'),
  expiresAt: v.number(),
})
  .index('by_token', ['token'])
  .index('by_household', ['householdId']),

// A reading invite; accepting deletes it
readingInvites: defineTable({
  token: v.string(),
  ownerId: v.string(),
  expiresAt: v.number(),
})
  .index('by_token', ['token'])
  .index('by_owner', ['ownerId']),

// One row per person who can see someone's shelf
readingShares: defineTable({
  ownerId: v.string(),
  viewerId: v.string(),
})
  .index('by_owner', ['ownerId'])
  .index('by_viewer', ['viewerId']),
```

### Changed tables

| Table                       | Change                                                                                                                                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `categories`, `ingredients` | `userId` becomes `householdId`, in the fields, the indexes and the search filter. Always shared, so no scope fields                                                                                                                          |
| `recipes`                   | `householdId`. `shareToken`, set while a recipe link is on. Indexes `by_household` and `by_share_token`, and `by_user` gains `householdId`                                                                                                   |
| `recipeIngredients`         | None                                                                                                                                                                                                                                         |
| `recipeHistories`           | `editedBy`                                                                                                                                                                                                                                   |
| `recipeImports`             | None. An import stays private to its `userId`                                                                                                                                                                                                |
| `shoppingLists`             | Removed, once the migration has moved its items                                                                                                                                                                                              |
| `shoppingListItems`         | `userId`, the member who added it, and `householdId`. `shoppingListId` goes once the migration has run. Indexes `by_user` and `by_household`, and `by_list` and `by_list_and_order` go                                                       |
| `todoLists`                 | `householdId`. Index `by_household`, and `by_user` gains `householdId`                                                                                                                                                                       |
| `todos`                     | `householdId` and `completedBy`. Index `by_household_list_and_completedAt`, the twin of today's index, which gains `householdId`. A to-do in an extra list has the same `householdId` as its list, and changing the list's scope rewrites it |
| `books`                     | `private`                                                                                                                                                                                                                                    |
| `readingEvents`             | None                                                                                                                                                                                                                                         |

### What changes for existing data

Done for each user on their first visit:

- A `users` row and a solo `households` row.
- Their `categories` and `ingredients` move from `userId` to `householdId`. The old `userId` fields and `by_user` indexes on these two tables stay until a cleanup MR removes them.
- Existing recipes, to-do lists and to-dos have a `userId` and no `householdId`, which makes them private rows. They become household rows when their owner answers the two questions on creating the first invite link, or shares them one by one. Shopping items become private rows through the migration in MR 3.

### What the larger operations write

- **Join.** Sets the joiner's `users.householdId`, merges their ingredients and categories into the household's and re-points their `recipeIngredients` and `shoppingListItems`, then deletes their old household.
- **Leave.** Creates a household, copies the ingredients, the categories and the household recipes into it, and re-points the leaver's private recipes and private shopping items to the copies.
- **Recipe link.** Sets `shareToken`. The public page reads the recipe through `by_share_token`, the only query that needs no sign-in.

## Phases

One MR per phase. Each leaves the app working and can be released on its own.

| #   | MR               | Contents                                                                                                                                                                                                                             | What changes for the user                                                               | Needs             |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ----------------- |
| 1   | Recipe links     | `shareToken`, the public read-only page, "Share" and "Stop sharing", "Save a copy" through the recipe form with name matching                                                                                                        | A recipe can be sent as a link and kept by the recipient                                | Nothing           |
| 2   | Households       | `users` and `households` tables, a solo household per user, the profile copied from Clerk, the ingredient and category migration, the settings page with the household section, invites, the library merge on join, leave and remove | Two people share one ingredient library. Recipes, shopping and to-dos are still private | Nothing           |
| 3   | Shared kitchen   | Household recipes and shopping items, the mark, scope toggle and filter as shared components, "Make private", "edited by", the duplicate rules, the two join questions, default scopes, scope words in voice commands                | Recipes and shopping items can be private or household                                  | 2                 |
| 4   | Household to-dos | The merged main list, the scope of extra lists, "completed by", reusing the components from MR 3                                                                                                                                     | To-dos can be private or household                                                      | 3                 |
| 5   | Reading          | Reading invites and the settings section, a person's shelf read-only, stats of several people side by side, private books, the "Friends" card with following, the weekly reading goal, "Add to my library"                           | Invited people can see your shelf                                                       | `users` from MR 2 |

MR 2 is the riskiest, because its migration rewrites the ingredients and categories of every user. It works without household recipes because every existing recipe and shopping list is already a private row, so joining only has to merge the ingredient library.

MR 3 is the largest. If it gets too big to review, recipes and shopping split cleanly into two MRs, with the shared components in the first.

MRs 1 and 5 don't depend on the kitchen work and can go in any order.

Later: to-do assignment, extra to-do lists on the dashboard, named shopping lists, free-text private shopping items, side-by-side progress on a common book, notifications.

## Decisions

Settled:

- One household per user.
- Recipes, shopping items and to-dos are private or household. Nothing is shared with single people.
- Shopping items and main-list to-dos show as one merged list with a mark per row.
- Extra to-do lists have one scope per list.
- Reading is shared by invite, with anyone, and ignores the household.
- Recipes leave the household as a link with "Save a copy".
- The scope filter, household extra to-do lists and "Make private" all stay in the first version.
- A leaving member takes a copy of the library and of all household recipes.
- No roles beyond the owner managing members.

Added in the review, to confirm:

| Question                                                                       | Proposed                                                                   |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Are the default scopes per user or per household?                              | Per user                                                                   |
| Who is asked about existing recipes and shopping items when a household forms? | Both people, with the same two questions                                   |
| Who can delete a household thing?                                              | Every member. Only making it private is limited to the member who added it |
| How does the owner leave?                                                      | By handing the household to another member first                           |
| Do invite links work more than once?                                           | No. Single use, seven days                                                 |
| Does a recipe link page show who shared it?                                    | No                                                                         |

Considered as cuts and kept, because none of them saves much:

| Feature                                             | What it costs                                                                                   |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The filter on the recipes, shopping and to-do pages | One small component over rows the page has already loaded. No backend work                      |
| Household extra to-do lists                         | The same scope fields and access check as every other household thing, plus the mark on the tab |
| "Make private" on a household thing                 | The same mutation as "Share with household", run the other way                                  |

## Sources

- [AnyList: sharing recipes and the meal plan with your household](https://help.anylist.com/articles/share-recipes-meal-plan/)
- [AnyList: how do I share a list?](https://help.anylist.com/articles/share-list/)
- [AnyList: sending recipes via email or AirDrop](https://help.anylist.com/articles/send-recipe/)
- [Mealie: features](https://docs.mealie.io/documentation/getting-started/features)
- [RecipeSage on Mela's library sharing](https://recipesage.com/alternatives/mela/)
- [Bring!: collaborative lists](https://getbring.com/en/features/collaborative)
- [Shopping Share on the App Store](https://apps.apple.com/app/id1034363967)
- [OurList on the App Store](https://apps.apple.com/us/app/id1332042987)
- [Grocery Gadget on the App Store](https://apps.apple.com/us/app/grocery-gadget/id287932487)
- [Apple: share and assign reminders](https://support.apple.com/en-US/105124)
- [Todoist: manage team tasks](https://todoist.com/help/articles/manage-team-tasks-in-todoist-S99543QzY)
- [Book Riot: buddy reads on StoryGraph](https://bookriot.com/buddy-reads-on-storygraph/)
