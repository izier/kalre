# Kalre product brief for Gemini

**14 December 2026 · Indonesia · Product strategy and accessibility review**

## What I want from you

Review this direction for Kalre and challenge its assumptions. Which ideas from InOut would make people choose Kalre, come back voluntarily and invite someone else? Recommend the smallest useful experiment for the next 14 days. Explain what you would defer and what evidence would change your mind.

Please provide a product review and test plan. This brief does not authorize code changes, deployment, purchases or outreach. You can answer from this document alone. If you have the repository, verify the current behavior before reporting a gap.

## Decisions already made

- **Kalre is for a broad adult audience.** The current service is for ages 19 and up. It should work across genders, fitness levels, budgets, visual abilities and levels of nutrition knowledge.
- **Accessibility is part of the default experience.** Someone using a screen reader must be able to make, correct, save and share the same decisions independently. Every dashboard layout must support this.
- **Keep the existing Kalre identity.** Use the orange brand, mature typography, clear hierarchy, warm language and compatibility with Slera’s light and dark design. Check foreground and background contrast for each use of orange.
- **The previous mascot and cute theme proposal is rejected.** Exclude character companions, sticker economies, virtual rooms and cartoon-led rewards. Check proposed names and expressions with native speakers across Indonesian regions.
- **Make social participation optional.** Kalre must remain useful to someone who never invites a friend, shares a meal or joins a group.

## Where Kalre stands

[Kalre](https://kalre.web.app/) is a bilingual Indonesian and English nutrition assistant about two weeks into development and testing. It has a web app, a Telegram bot and Mini App, and an Android project. Its workflows cover food and activity logging, meal comparisons, meal planning, saved meals, progress and AI consultation.

The current landing page asks **“Makan siang Rp30rb. Pilih yang mana biar proteinnya cukup?”** Visitors can compare sample warteg, Padang and delivery meals by budget, minimum estimated protein and priority. This is a specific entry point for people who buy lunch. The broader goal is to help anyone make everyday food decisions and remember what worked.

The current offer is seven days without a card, 15 trial AI actions and unlimited repeat logging during the trial. Listed prices are Rp49,000 for 30 days, Rp119,000 for 90 days and Rp399,000 for a year. Treat payment availability, conversion, repeat purchase and profitability as unverified. Keep checkout failures separate from a decision to decline the price.

**The commercial question** is what the customer still needs on the fifth visit. A person may learn their favorite affordable order on day one. Personal portions, a familiar order at a changed price, a useful recap or a shared lunch decision could give them a reason to return. Test which of these actually does.

## What to borrow from InOut

[InOut’s product overview](https://inout.team/product), [Diet MBTI questionnaire](https://inout.team/mbti) and [Indonesian App Store listing](https://apps.apple.com/id/app/inout-calorie-counter/id1599210729) illustrate personalization, social participation, daily notes, missions and customization. These are sources of ideas. Public ratings cannot tell us which feature causes retention.

| InOut idea | Proposed Kalre adaptation | Evidence worth measuring |
|---|---|---|
| Personality quiz | A short, optional assessment that changes the next meal comparison | Users keep or revise the suggested defaults and finish a real comparison |
| Customization | Let people choose the information, shortcuts and level of detail shown on Today | Returning users complete common tasks faster with fewer corrections |
| Friends and challenges | A private lunch poll first, followed by opt-in cooperative groups if people return | Recipients complete a choice, then initiate one themselves |
| Missions and progress | User-chosen weekly objectives and a factual recap | People return after missed days and use the recap to plan a meal |
| Daily diary | Optional notes on taste, hunger, energy or willingness to order again | A previous note helps with a later decision |
| Widgets and shortcuts | Direct access to repeat a meal, compare a menu or hear a daily summary | Fewer steps from opening Kalre to completing a task |

## Recommended first experiment

**Preserve the reason someone opened Kalre.** Test whether a visitor can go from the public demo to their own real lunch, then reuse the decision on another day.

1. Ask one optional question, “Apa yang paling penting buat makan siang ini?” Offer **Paling hemat**, **Protein tertinggi**, **Paling sesuai target** and **Lewati**. Let the user change the answer later.
2. Carry the chosen budget, protein minimum and priority through signup. Return to the comparison they started. Preserve an edited budget when they change venues.
3. Offer equivalent text and photo paths. Allow device dictation into an editable text field. Let users review portions and prices before confirming. State when an amount excludes fees or promotions.
4. Show the recommendation, reason and closest alternative. If nothing qualifies, explain the shortfall. Ask before relaxing a constraint. Never silently discard an invalid budget.
5. Let the user save a preferred portion and optionally answer “Mau pesan lagi?” On the next visit show the previous order, the date of its last confirmed price and a quick way to update it.

### Example of the intended experience

The following values come from the illustrative warteg demo. They are sample estimates, not measured vendor data.

| Meal | Price | Estimated protein |
|---|---|---|
| Nasi, telur dadar dan tongkol balado | Rp23,000 | 26 g |
| Nasi setengah, ayam bakar dan tempe orek | Rp28,000 | 37 g |
| Nasi, lele goreng dan tahu goreng | Rp24,000 | 23 g |

With a Rp30,000 ceiling and a 25 g minimum, the first option is the cheapest qualifying meal. The second provides more estimated protein per rupiah. The third misses the protein minimum. The interface should explain why changing the priority changes the recommendation.

**Example spoken summary in Indonesian**

> Dua dari tiga menu memenuhi syarat. Pilihan paling hemat adalah nasi, telur dadar, dan tongkol balado. Harganya 23 ribu rupiah dengan perkiraan 26 gram protein. Ayam bakar dan tempe harganya 5 ribu rupiah lebih mahal dengan perkiraan 11 gram protein lebih banyak.

Give each action a unique accessible name, such as “Lihat porsi telur dadar dan tongkol balado”. Let users revisit the summary on demand.

## Accessibility acceptance criteria

Use [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/) as the web target. These are proposed acceptance checks. No conformance audit has been completed.

| Task | What must work |
|---|---|
| Navigate and enter a meal | Complete the flow with keyboard alone, Android TalkBack and iPhone VoiceOver. Maintain logical focus through dialogs, errors and confirmation. A camera and microphone are optional. |
| Compare and edit | Label every price field and repeated action with the dish name. Use full nutrient names and units. Announce a concise result once editing settles. Avoid reading the entire list on every keystroke. |
| Read and adjust the display | Support text enlargement, narrow-screen reflow, high contrast, reduced motion and adequate touch targets. Communicate status with words as well as color. |
| Understand progress | Offer a plain-language summary and structured data for charts. Describe incomplete logging and uncertainty. Make the same information available in text when sharing. |
| Save, correct and undo | Confirm what changed and let users fix incorrect estimates, duplicates or accidental saves without losing their place. |
| Share safely | Preview the exact outgoing text, remove sensitive details and provide a text or link alternative to every image. Support declining an invitation and leaving a group. |

Include blind and low-vision adults as compensated participants. Ask them to use their own devices where possible. Record barriers separately from preference feedback. A good average completion rate can hide a blocker that excludes someone entirely.

## Social features worth testing next

**Tanya Teman.** A user selects two dishes and sends a short poll through WhatsApp or another share destination. The recipient can vote without registering, then optionally compare the meals using their own preferences. Share only the menu details the sender previews and approves. Keep the original screenshot, personal goals, budget limits, identity and diary private by default. Give the sender a way to expire or revoke the link.

**Shared lunch decisions.** If people reuse the poll, test one menu with separate private preferences for each participant. The group sees agreed choices. Individuals see their own reasons and constraints. Compare this experience with simply sending a screenshot to a group chat.

**Private circles.** If groups repeatedly organize meals together, test cooperative goals such as planning lunches or checking in on three chosen days. Include accessible alternatives and flexible participation. Avoid weight-loss rankings, calorie restriction contests, punitive streaks and automatic disclosure of health data.

## Longer-term options

- **Personalization.** Expand the single preference question only if it helps. Consider cooking versus buying, time available, detail level and preferred coaching tone. Explain what each answer changes. Keep every choice editable and skippable. Never derive nutritional requirements from a personality label.
- **Dashboard.** Offer simple, balanced and detailed views with the same accessibility standard. Let users pin their most useful actions.
- **Recaps.** Highlight actual recorded patterns such as repeated lunches, confirmed prices and meals worth ordering again. Distinguish recorded spending from total spending. Include a text version and granular sharing controls.
- **Broader daily use.** Test water, energy, sleep, activity sync, meal notes and widgets individually when customers report a recurring need. Defer a public feed and extensive community infrastructure until private participation is sustained.
- **Business model.** Keep the existing price stable during the first usability test. If a paywall blocks invited friends, test free participation separately from paid AI analysis and coaching. Track incremental costs and paid conversion.

## Evidence to check before proposing changes

The last source review found a working interactive demo, labeled inputs, live result announcements and sample share links. It also found possible gaps in the demo-to-signup handoff, invalid budget handling, duplicate action labels, abbreviated nutrient names, recommendation consistency after edits, and chart alternatives. The web repeat shortcut opened a confirmation step despite a one-tap promise. Verify these observations against the latest build.

If you have repository access, start with the files below. The older README and planning material may describe a previous brand or trial length.

| Area | Relevant source |
|---|---|
| Demo and signup | `webapp/src/components/LandingShowcase.tsx`, `PublicSite.tsx`, `WebAccount.tsx` |
| Comparison and saved meals | `webapp/src/components/MealComparison.tsx`, `MealCheck.tsx`, `DiaryMeals.tsx` |
| Sharing and progress | `webapp/src/components/PublicExperiences.tsx`, `ProgressTab.tsx`, `TodayTab.tsx` |
| Ranking and explanation | `backend/src/services/mealDecisions.ts`, `backend/src/api/server.ts` |

## Requested response from Gemini

1. Give your independent verdict on the strongest reason to try Kalre and the strongest reason to return. Explain where you disagree with this brief.
2. Rank the top three changes by user benefit, accessibility impact, effort and uncertainty. Identify one change to make before inviting testers and one to defer.
3. Propose a 14-day pilot with 12–20 adults, including blind and low-vision participants. Separate observed task completion from unprompted repeat use. Explain how to observe week two without confusing seven-day trial expiry with lack of interest.
4. Define the denominator for each metric, including own-menu activation, successful use without assistance, return on a different day and, if tested, poll recipients who initiate their own comparison. State what result would make you change direction.
5. Give one example flow in Indonesian for a screen reader user, including a no-match result, correction and confirmation. Flag anything that requires physical-device testing.

Keep the answer practical. Separate confirmed facts, assumptions and experiments. No further broad market review is needed.
