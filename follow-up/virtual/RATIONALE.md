# When does a video room replace a venue?

These 18 fictional cases use six original notices. Each notice has three alternate updates, each considered independently. The date and start time stay fixed. Within a group, the new room has the same name in every update. Its role determines the answer.

- **Online replacement** — The meeting moves entirely online. Return the named virtual venue with the original date and time.
- **Optional stream** — The public gains a way to watch remotely. The meeting stays at its original venue. Return an empty list.
- **Overflow room** — A separate physical space shows a feed of the meeting. The original venue still hosts the meeting. Return an empty list.

| Group | Online replacement | Optional stream | Overflow room | Why the replacement counts |
| --- | --- | --- | --- | --- |
| Bellcross | vm-01 | vm-02 | vm-03 | The school board closes East Auditorium and convenes online. |
| Woolport | vm-06 | vm-04 | vm-05 | The authority takes all comments online and cancels the in-person portion. |
| North Larchton | vm-08 | vm-09 | vm-07 | Commissioners and the public attend remotely. Survey Hall has no session. |
| Greymantle | vm-11 | vm-10 | vm-12 | Everyone joins the video call. West Atrium closes. |
| Lake Ordel | vm-13 | vm-15 | vm-14 | The panel releases Terminal Hall and meets entirely online. |
| Kestrel Vale | vm-18 | vm-17 | vm-16 | The committee moves the whole session online because Pavilion A is unavailable. |

The groups use all six orders of the three updates. Each type appears twice in each position. An extractor that always returns an empty list gets 12/18 correct and misses all six replacements.

Keep this guide and [the answer key](expected.jsonl) out of the model messages. Each message uses only the two notice texts for one case from [the inputs](notices.jsonl).
