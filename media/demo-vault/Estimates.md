# Estimates

Back-of-the-envelope numbers for [[Weather App]].

## Calls a day

With one cached call every $t = 30$ minutes per city, the calls a day for $n$ cities are:

$$
C = n \cdot \frac{24 \cdot 60}{t} = n \cdot 48
$$

For $n = 50$ cities that is $C = 2{,}400$ calls, well under the free limit in [[Research]].

## Rain threshold

The page says **Yes** when the expected rain over the next hours passes a threshold:

$$
\sum_{h=1}^{12} p_h \, r_h \geq 0.5 \text{ mm}
$$

where $p_h$ is the chance of rain and $r_h$ the amount in hour $h$.
