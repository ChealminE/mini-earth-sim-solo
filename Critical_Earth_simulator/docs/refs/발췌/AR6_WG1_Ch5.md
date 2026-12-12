# AR6 WG1 Chapter 5 — Global Carbon and other Biogeochemical Cycles and Feedbacks

- 발행: Canadell, J.G., P.M.S. Monteiro, M.H. Costa, L. Cotrim da Cunha, P.M. Cox, A.V. Eliseev, S. Henson, M. Ishii, S. Jaccard, C. Koven, A. Lohila, P.K. Patra, S. Piao, J. Rogelj, S. Syampungani, S. Zaehle, and K. Zickfeld, 2021. In Climate Change 2021: The Physical Science Basis. Cambridge University Press, pp. 673–816, doi:10.1017/9781009157896.007 (PDF 2쪽 인용 안내)
- 원본: ipcc.ch 5장 PDF. 2026-12-12 대조
- 쓰는 곳: 등록부 shell_omega(극지 바다 Ω 설명)

## PDF 45쪽 (인쇄 717) — 5.3.3 해양 산성화 관측
"In the Arctic Ocean, a temporally limited time series of carbonate chemistry measurements prevents drawing robust conclusions on ocean acidification trends. However, the carbonate saturation state (Ω) is generally low, and observational studies show with robust evidence that the recent extensive melting of sea ice ... result in the decline of Ω of aragonite to undersaturation"
"The low saturation state of aragonite (Ω about 1) has also been observed in surface waters of the Antarctic coastal zone"

## PDF 48쪽 (인쇄 720) — 전망
"There is high agreement among modelling studies that the largest pH decline and large-scale undersaturation of aragonite in surface seawater start to occur first in polar oceans"
"In the Southern Ocean, the aragonite undersaturation starts in the 2030s in RCP8.5"

## 메커니즘 — 원문 대조한 상수로 엔진 계산(js/earth-model.js seawaterState, 420 ppm, S 35)
| 수온 | 용존 CO₂ μmol/kg | CO₃²⁻ μmol/kg | Ω(아라고나이트) |
|---|---|---|---|
| 0 °C | 26.4 | 90.6 | 1.37 |
| 5 °C | 21.9 | 111.3 | 1.68 |
| 18 °C | 14.4 | 177.9 | 2.75 |
| 28 °C | 11.1 | 239.9 | 3.87 |
K0 Weiss(1974), K1·K2 Lueker et al.(2000), Ksp Mucci(1983) — 세 상수 모두 원 논문과 대조함(2026-12-11).
