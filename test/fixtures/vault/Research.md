# Research

Notes for [[Weather App]].

## Data sources

| Option | Key needed | Hourly rain | Free limit |
| --- | --- | --- | --- |
| Source A | No | Yes | 10,000 calls a day |
| Source B | Yes | Yes | 1,000 calls a day |
| Source C | Yes | No | 500 calls a day |

Source A is the only one with hourly rain and no key. The choice is in [[Decisions]].

## Rain threshold

A forecast says "rain" from 0.1 mm an hour, which is barely a drizzle. The app should say **Yes** only from about 0.5 mm an hour. The numbers are in [[Estimates]].

## Open questions

- Does the source give the chance of rain, or only the amount?
- How far ahead is the hourly forecast reliable?
