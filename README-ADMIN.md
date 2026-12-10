# Managing PrevPapers: a guide for the site manager

You do not need to write code. Everything is done in the admin page.

**Open the admin:** go to `your-site-address/admin/` and choose **Login with GitHub**.

> [Screenshot: the login screen]

## How saving works (read this once)

Every change goes through three steps, so nothing reaches visitors by accident.

1. **Draft:** you are still working. Visitors cannot see it.
2. **In review:** ready for a second look.
3. **Ready:** move it here when you are happy, then press **Publish > Publish now**.

After you publish, the website updates in about a minute. If you make a mistake, tell the person who set up the site: every change is saved in history and can be undone.

> [Screenshot: the Draft, In review and Ready columns on the Workflow page]

## The left menu

| Menu item | What it holds |
| --- | --- |
| Exams | One entry per exam (SSC CGL, IBPS PO...) |
| Papers | One entry per paper (an exam, a year, a link) |
| Notifications | Notices about recruitment, admit cards, results |
| Mock tests | Practice tests and their questions |
| Site settings | Site name, home page picks, ads, social links |
| Pages | About, Contact, Privacy policy, Disclaimer, Terms |

## Add a new exam

1. Click **Exams**, then **New Exam**.
2. Fill in:
   - **Short name:** how students write it, like `SSC CGL`. This also makes the page address, so choose it carefully.
   - **Full name** and **Conducting body**.
   - **Category:** pick from the list.
   - **Other names students search for:** add names like `CGL` and `Combined Graduate Level`. This helps the search box find the exam.
   - **Description, pattern, syllabus, eligibility:** write these in your own words. Copy nothing from other sites. Check the facts on the official website.
   - **Official website:** the full address, starting with `https://`.
   - **Show on the home page:** switch on for the most popular exams.
3. Click **Save**, then move it to **Ready** and **Publish**.

> [Screenshot: the new exam form]

## Add a paper

1. Click **Papers**, then **New Paper**.
2. Pick the **Exam** from the list, then enter the **Year**.
3. **Shift or tier:** for example `Tier 1` or `Shift 2`. If there is only one paper that year, leave `Single shift`.
4. **Link to the official paper:** open the official site, find the paper, copy its address and paste it here. Do not upload copies.
5. Save and publish.

The paper count and the year dots on the exam card update by themselves.

> [Screenshot: the new paper form]

## Add a notification

1. Click **Notifications**, then **New Notification**.
2. Fill in the **Title**, pick the **Exam** (if there is one) and the **Type**.
3. Set **Posted on** and the **Last date to apply**.
4. Paste the **Link to the official notice**.
5. Write a short **summary** in your own words: what it is, who can apply, the key dates.
6. Keep **Status** as `published`, then save and publish.

**Notices found automatically** arrive as drafts. Open each one, read the official notice, fix the title, add the last date and a summary, then set Status to `published`.

> [Screenshot: the notification form]

## Add a mock test

1. Click **Mock tests**, then **New Mock test**.
2. Enter the **Title**, pick the **Exam**, set the **Time allowed** and **Total marks**.
3. **Negative marking:** `0` means none. `0.25` means a wrong answer loses a quarter of a question's marks.
4. Keep **Status** as `draft` while you add questions.
5. Under **Questions**, click **Add questions** and for each one:
   - type the question
   - add exactly four options
   - set **Correct option** to 1, 2, 3 or 4 (1 is the first option)
   - write a short explanation, which students read after the test
6. When all questions are in, set **Status** to `published`, save and publish.

A test with a question that has fewer than four options or a wrong correct number is skipped and does not appear. The person who runs the build will see a warning naming the problem.

> [Screenshot: the question list in a mock test]

### Adding many questions at once

If you have the questions in a spreadsheet, ask the person who set up the site to import them. Use these columns in the first row:

`question, optionA, optionB, optionC, optionD, correct, explanation`

Put `A`, `B`, `C` or `D` in the `correct` column. Save the spreadsheet as CSV. The same works for papers with the columns `exam, year, shift, language, officialLink`. Example files are in the `templates` folder.

## Choose what is on the home page

1. Click **Site settings > Settings**.
2. **Exams shown first on the home page:** pick up to eight exams, in the order you want.
3. **Mock test shown on the home page:** pick one test.
4. Save and publish.

## Remove the sample content

The site starts with sample exams, papers, notifications and tests, marked **Sample**.

1. Replace them with real content, or delete them from each menu. Open an entry and use **Delete**.
2. In **Site settings**, switch off **Show a "sample content" bar**.

## Turn on ads

1. Wait until AdSense has approved the site.
2. In **Site settings**, paste the **Google AdSense publisher ID**.
3. Paste the **ad unit IDs** if you made them, or use Auto ads in the AdSense dashboard.
4. Switch off the grey **advertisement space** boxes.

Never ask for or add a page that makes visitors wait on an ad before reaching papers. It breaks AdSense rules and can close the account.

## Weekly jobs

- **Monday:** if a link is broken, a "Broken links report" appears under **Issues** on GitHub. Open each link in a browser. If it really is broken, find the new address on the official site and fix it under **Papers**.
- **Every day:** if new notices were found, a pull request called "New draft notifications to review" appears on GitHub. Review the drafts in the admin, publish the good ones, then merge the pull request.

## Rules to keep the site safe

- Always link to the **official** source. Do not upload or host paper PDFs.
- Write all descriptions in your own words.
- Mock test questions must be your own. Do not copy from books or coaching websites.
- Check every date on the official website before you publish.
- Never add anything that suggests the site is a government website.

## If something looks wrong

| What you see | What to do |
| --- | --- |
| A new entry does not appear on the site | Wait two minutes. Check it is published, not draft. Check the Status field is `published`. |
| A mock test is missing | Check Status is `published` and every question has four options and a correct number from 1 to 4. |
| A paper is missing from its exam | Check the **Exam** and **Year** fields on the paper. |
| You cannot sign in | Ask the site owner to add your GitHub account to the repository. |
