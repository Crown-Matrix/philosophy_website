# README


How was this codebase made?

1. Human - System design planning (schema.png -> codebase-map.html)
2. AI + Human - Oversaw the generation of the ai's work, skimming the individual modules as well as the small design choices (caching, CSP, storage apis)
3. AI + Human - A final codebase scan for the basic vulnerabilities. Flags were human verified and fix recommended were from a human. As well as a human codebase logical skim.
4. Multi-agentic confirmation of each bug, ensuring independency of context, hallucination, and search verbosity depth.
5. This disclosure is important because while the codebase has been checked with alot of depth, it is not rigorous. As a static frontend stack, the stakes are low and the use of AI in this context is moral and acceptable by industry standard
