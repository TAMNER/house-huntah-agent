# House Huntah

I built House Huntah when four of us were looking for a London rental.
Between 31 July and 10 August 2026 it found **51 listings**. Thirteen reached
our shortlist, I approved six enquiries and we booked three viewings.

The most useful part was being able to check a rejection. A listing could
advertise a lounge even when the floorplan showed a kitchen doing both jobs.
I could read the evidence, overrule the decision and put the property back
in the queue.

![House Huntah dashboard showing invented listings and assessment notes](docs/dashboard.png)

## Try the search

[Download the project](https://github.com/TAMNER/house-huntah-agent/archive/refs/heads/main.zip),
unzip it and open [house-huntah.html](house-huntah.html) in a browser.
Filter the eight listings by status, search for an address and open a
listing to see the evidence. The page works offline. The listings, addresses
and people in it are fictional.

## How a listing became a viewing

A scheduled Claude Code session opened saved searches on Rightmove and
Zoopla. It read new listings, floorplans and maps against the
[search rules](SPEC.md). Where a photo couldn't settle a question, it
added a check for the viewing.

- [The store](scripts/store.mjs) combined duplicate listings and kept a reason for each rejection or override.
- [The decision tool](scripts/decisions.mjs) checked who sent a Telegram approval and which listing it covered.
- [The enquiry tool](scripts/enquiry.mjs) prepared a draft. I confirmed each form separately before submission.
- [The calendar tool](scripts/ics.mjs) turned a booked time into an invite with a checklist.

One scheduling bug was particularly easy to miss. Two sessions were running
at once, and both could poll the portals. A second session skipped a run if
a peer had checked recently. Counting a skip as a fresh poll would have
allowed the two sessions to keep skipping each other. The final rule used
the last real poll. Of 175 recorded runs, 99 polled and 76 stood down.

## What I would change

The rules were good at weeding out unsuitable properties. The best places
we found still came from outside these two searches. I'd widen the sources
before spending more time on the scoring.

## Reproduce the dashboard

With Node.js 22, run these commands from the project root. There are no
packages to install.

```sh
node --test scripts/*.test.mjs
node scripts/dashboard.mjs --demo --out=house-huntah.html
```

The tests use temporary data. The demo runs from a fixed set of examples
and leaves out live refresh and portal links. The older session notes,
specification and tickets record decisions at different stages of the
search. The account above describes how I handled enquiries in the final
run.

[Build record](tickets/README.md) · [MIT licence](LICENSE)
