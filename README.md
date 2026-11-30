# Setup

### 1. Clone the repo

```bash
git clone https://github.com/Crown-Matrix/philosophy_website.git #downloads it
cd ./philosophy_website #goes to it
```

### 2. Review the script (recommended)

`setup.sh` is a shell script, so it runs with the same permissions as your user account. You're welcome to read through it before running it.

**Optional: have an AI review it.** On macOS, copy the script to your clipboard and paste it into an AI of your choice:

```bash
pbcopy < ./setup.sh
```

You can also have the AI go through the whole repo. Tell it to focus on:

- `./public/`
- `./netlify/functions/`

### 3. Run it

Grab a personal access token (PAT) from your Netlify account:
[User settings → Applications → New access token](https://app.netlify.com/user/applications#personal-access-tokens)

Then run:

```bash
./setup.sh
```

If no token is found, the script prompts you for one. Paste it into the terminal (input is hidden).

> [!WARNING]
> **Make sure you don't overwrite another site on your account.**
> The script reuses any site ID it finds in `NETLIFY_SITE_ID` (in your shell or in `.env`) and deploys over that site.
> Only set it to the site you want to update, or leave it unset to create a new one.
> You can check with `echo $NETLIFY_SITE_ID` before running.

## 🛠️ Useful options

| Command | What it does |
| --- | --- |
| `./setup.sh --check` | Verifies the token and repo only. Nothing is written or deployed. |
| `./setup.sh --site-name my-quizzes` | Chooses the Netlify subdomain. |
| `./setup.sh --new-site` | Creates a fresh site and ignores any saved site ID. |
| `./setup.sh --yes` | Skips the deploy confirmation prompt (for CI). |


---
---
#

# How was this codebase made?
---
---

1. Human - System design planning (schema.png -> codebase-map.html)
2. AI + Human - Oversaw the generation of the ai's work, skimming the individual modules as well as the small design choices (caching, CSP, storage apis)
3. AI + Human - A final codebase scan for the basic vulnerabilities. Flags were human verified and fix recommended were from a human. As well as a human codebase logical skim.
4. Multi-agentic confirmation of each bug, ensuring independency of context, hallucination, and search verbosity depth.
5. This disclosure is important because while the codebase has been checked with alot of depth, it is not rigorous. As a static frontend stack, the stakes are low and the use of AI in this context is moral and acceptable by industry standard

---
---
---