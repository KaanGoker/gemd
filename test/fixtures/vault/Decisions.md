# Decisions

What we chose for [[Weather App]], one line each.

> [!success] Data: Source A
> No key, hourly rain and a free limit far above what we need. See [[Research#Data sources]].

> [!warning] No accounts
> The app stores nothing about the user. The city lives in the page link, so there is no sign-in.

> [!question] Open: show the rain chance?
> Only if the source gives it. Waiting on [[Research#Open questions]].

> [!note] Cache for 30 minutes
> The forecast changes slowly, so one call every 30 minutes per city is enough. The math is in [[Estimates]].
