# The solubility of calcite and aragonite in seawater at various salinities, temperatures, and one atmosphere total pressure

- 발행: Mucci, A. (1983) American Journal of Science 283, 780–799. https://doi.org/10.2475/ajs.283.7.780
- 원본: ajsonline.org 논문 쪽의 첨부 PDF(스캔본, 20쪽, 글자 추출 불가) — 2026-12-11 받음
- 안내: 스캔본이라 아래 식은 쪽 이미지를 보고 옮겼다. 값은 이미지로 확인할 것.

## PDF 16쪽 (인쇄 795) — 식 (17), 아라고나이트 열역학적 용해도곱
이미지: Mucci_1983_p795.jpg

log K°a = −171.945 − 0.077993 T + 2903.293/T + 71.595 log T   (17)

## PDF 17쪽 (인쇄 796) — 표 7, 해수 화학량론적 용해도곱의 염분 항
이미지: Mucci_1983_p796.jpg

log K*sp − log K°sp = (b0 + b1 T + b2/T) S^0.5 + c0 S + d0 S^1.5

| 광물 | b0 | b1·10³ | b2 | c0 | d0·10³ | σ |
|---|---|---|---|---|---|---|
| Calcite | −0.77712 | 2.8426 | 178.34 | −0.07711 | 4.1249 | 0.010 |
| Aragonite | −0.068393 | 1.7276 | 88.135 | −0.10018 | 5.9415 | 0.009 |

## 앱과 대조 (js/earth-model.js carbonateConstants, logKsp)
식 (17) + 표 7 아라고나이트 행과 계수가 모두 같다. 25 °C·S 35에서 앱 값 log Ksp = −6.1883.
