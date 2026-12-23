# Cloudflare Account Move Plan

> **This is a checklist for a person, not a coding agent.** Every step changes a live account, so Peter does them. An agent can help read settings and check results, but must not make the changes.

**Goal:** Move yorkcityharmonisers.com from Peter's Cloudflare account to one the choir owns, before any members' data is stored.

**Approach:** Build a working copy of the site in the new account first, then switch the domain's nameservers. The old account stays untouched for a week as the way back.

**Spec:** `docs/superpowers/specs/2026-12-23-members-area-design.md` ("Setup and running")

## What's there now

Checked from public records on 23 December 2026:

- The domain is registered through Tucows, which is Hover's wholesaler, so the registrar is probably Hover. Its nameservers are `dean.ns.cloudflare.com` and `lina.ns.cloudflare.com`.
- Email is hosted by Hover: MX `10 mx.hover.com.cust.hostedemail.com`, TXT `v=spf1 include:_spf.hostedemail.com ~all`, and `_dmarc` TXT `v=DMARC1; p=none;`.
- DNSSEC is off, so nothing needs turning off first.
- There is no `www` address.
- The repository contains no Cloudflare account ID, so the move needs no code changes.
- The nightly rebuild isn't configured in the repository. It must be found in the old account.

Public checks can't list every DNS record. Step 2 gets the full list.

## Risks

- **Choir email:** if the email records are missing when the nameservers switch, incoming email can fail. Compare the records before switching.
- **Website:** expect a gap of minutes, and possibly longer, while the new account issues a security certificate. Choose a quiet time, not the week of a concert or a recruitment push.

---

### Part 1: Create the choir's account

- [ ] **Step 1: Create the account.** Use an email address the choir controls that is **not** `@yorkcityharmonisers.com`. If the domain breaks, you must still be able to receive sign-in and recovery emails.
- [ ] **Step 2: Secure it.** Turn on two-factor authentication and store the recovery codes somewhere the committee can reach.
- [ ] **Step 3: Invite a second person** as Super Administrator. Check they can sign in before going further.
- [ ] **Step 4: Check the registrar.** Confirm you can sign in to Hover and find the nameserver setting. If the Hover account is also personal, note it as a separate thing to hand over.

### Part 2: Record what exists

- [ ] **Step 1: Export DNS.** Old account > the domain > DNS > Records > Import and Export > Export. Keep the file.
- [ ] **Step 2: Note other domain settings** that differ from the defaults: redirect rules, cache rules, email routing, SSL/TLS mode, "Always Use HTTPS".
- [ ] **Step 3: Note the Worker's settings.** Old account > Workers & Pages > `ych-website`: custom domains, build and deploy commands, build variables, preview builds, any secrets.
- [ ] **Step 4: Find the nightly rebuild.** Look for another Worker with a Cron Trigger, and for a deploy hook under `ych-website` > Settings > Builds. Copy that Worker's code and schedule.

### Part 3: Build the copy

- [ ] **Step 1: Connect the repository.** New account > Workers & Pages > Create > import `York-City-Harmonisers/ych-website`. Name it `ych-website`, and copy the build and deploy commands from Part 2.
- [ ] **Step 2: Turn preview builds off** (Settings > Build > Branch control).
- [ ] **Step 3: Check it.** Open the new `workers.dev` address. The home page, `/events`, `/news` and a made-up address (which should show the 404 page) must all work.
- [ ] **Step 4: Recreate the nightly rebuild.** Create a new deploy hook for `main`, then the scheduled Worker from Part 2 with the new hook's URL stored as a secret. Run it by hand and check that a build starts.

### Part 4: Switch the domain

- [ ] **Step 1: Add the domain** to the new account on the Free plan. Import the exported records.
- [ ] **Step 2: Compare every record** with the export, one by one. The three email records above must match exactly. Leave out the record that pointed at the old Worker, as the custom domain creates its own.
- [ ] **Step 3: Copy the settings** noted in Part 2, Step 2.
- [ ] **Step 4: Switch nameservers** at the registrar to the two the new account gives you. Write down the old pair: `dean` and `lina`.
- [ ] **Step 5: Wait for "Active"**, using "Re-check now" in the new account.
- [ ] **Step 6: Add the custom domain** `yorkcityharmonisers.com` to the new Worker straight away. If Cloudflare says it is in use, wait for the old account to show the domain as "Moved Away" and try again.

### Part 5: Check

- [ ] **Step 1: Website.** Open it on a phone using mobile data. Check that there is no certificate warning.
- [ ] **Step 2: Email.** Send a message to `hello@yorkcityharmonisers.com` from outside and reply to it.
- [ ] **Step 3: DNS.** This should show Hover's mail server:

```bash
dig +short MX yorkcityharmonisers.com
```

- [ ] **Step 4: Deployment.** Merge a small change and check that it goes live from the new account.
- [ ] **Step 5: Nightly rebuild.** The next morning, check that a build ran at midnight.

**If something goes badly wrong:** put the `dean` and `lina` nameservers back at the registrar. Cloudflare keeps the old copy for seven days after marking it "Moved Away", so do this within that time.

### Part 6: Tidy up, a week later

- [ ] **Step 1: Disconnect the repository** from the old Worker, then delete the old Worker and the old nightly rebuild. Check first that nothing else in your account uses them.
- [ ] **Step 2: Move billing.** Confirm there are no paid add-ons left on the old copy of the domain.
