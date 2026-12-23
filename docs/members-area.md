# Running the members' area

A guide for the choir's admins. You need no technical knowledge until "If something goes wrong".

The members' area is at <https://yorkcityharmonisers.com/members>. Every member has links to Songs, Recordings and Documents at the top of its pages. Admins also have People there, and a link on each of those pages to manage what is on it: "Manage songs", "Manage recordings" or "Manage documents".

## People

- **Add someone:** open People, enter their name and email address, and choose "Add person". They aren't emailed automatically, so copy the message shown and send it to them.
- **How they sign in:** they enter that email address, and are sent a code to type in. There is no password. If no code arrives, check that the address on the list is exactly the one they are using, then ask them to look in their junk folder.
- **Remove someone:** choose "Remove". They lose access straight away, even if they are signed in. Files they have already downloaded stay with them.
- **Change an email address:** remove the person, then add them again with the new address.
- **Admins:** choose "Make admin" or "Remove as admin". Keep at least two admins, so that one can help if the other is locked out. The site won't let you remove the last one.
- **"Saved, but sign-in hasn't been updated":** choose "Try again". Until it works, someone you added can't sign in. Someone you removed is still kept out.
- **The limit:** sign-in is free for 50 people. Someone takes a place when they sign in, and gives it up after a month without signing in.

## Songs

1. Open Songs, then "Manage songs". Choose "Add a song", enter a title and choose "Add song".
2. On the song's page, choose its files. You can choose several at once, up to 95 MB each.
3. Check the details of each file, then upload them. Leave the page open until they have all finished.

| Detail | What it is                                    | Examples                   |
| ------ | --------------------------------------------- | -------------------------- |
| Kind   | A learning track or a score                   |                            |
| Part   | Who sings it                                  | Tenor, Lead, Full mix      |
| Label  | What kind of track it is                      | predominant, left, missing |
| Group  | Keeps a set of files together under a heading | B♭ major, Metronome        |

Part, label and group are optional. Choose from the suggestions where you can, so that spelling stays the same.

- **Retire a song:** open the song from "Manage songs", choose "Edit song details", untick "Current song" and save. It moves to the "Other songs" list and keeps its files.
- **Replace a file:** upload the new one, check it, then delete the old one.

## Recordings and documents

- **Recordings** need the date of the rehearsal, which is used to group them. Their name is optional.
- **Documents** are open to every member. Keep committee papers and anything confidential somewhere else.

Only upload music that the choir has the right to share with its members.

## What can't be undone

**Deleting a song or file is permanent.** There is no bin and no backup of the files, so keep your own copy of everything you upload.

## Privacy

The [privacy note](https://yorkcityharmonisers.com/members-privacy) tells members what is held about them. Its text is in `src/pages/members-privacy.astro`.

- Remove people promptly when they leave.
- If a member asks for a copy of their details, or to have them deleted, tell the person named in the note.
- If you think someone has seen details or files they shouldn't have, tell that person straight away. Serious cases must be reported to the Information Commissioner within 72 hours.

## If something goes wrong

These steps need access to the choir's Cloudflare account. At least two people should have it, and the committee should know who they are.

The commands run in a copy of this repository, after `npm ci`. Sign in once to a profile for the choir's account:

```bash
npx wrangler auth create ych
```

### Every admin is locked out

Do both steps. The first lets the person sign in, and the second makes them an admin.

1. In the Cloudflare dashboard, open Zero Trust, find the Access group called "Members" and add their email address.
2. Run this with their own name and email address, in small letters:

   ```bash
   npx wrangler d1 execute ych-members --remote --profile ych --command "INSERT INTO members (email, name, is_admin) VALUES ('name@example.com', 'Their name', 1) ON CONFLICT (email) DO UPDATE SET is_admin = 1"
   ```

### People, songs or file details were changed by mistake

The database can be put back to any minute in the last 7 days. This undoes **every** change since then, and it can't bring back deleted files: they would be listed but wouldn't open.

1. Choose a time just before the mistake. The `Z` at the end means GMT, so in summer take an hour off.

   ```bash
   npx wrangler d1 time-travel restore ych-members --profile ych --timestamp 2027-01-31T18:30:00Z
   ```

2. Check the People page. Anyone removed since that time is back, so remove them again. Anyone added since then is missing, so add them again.
3. If you made no changes in step 2, add yourself again. The page will say that you are already on the list, but this also brings the sign-in list up to date.

### Pages show an error

Reload the page. If the error keeps coming back, open `ych-website` under Workers in the Cloudflare dashboard and look at its logs, which go back up to 7 days.
