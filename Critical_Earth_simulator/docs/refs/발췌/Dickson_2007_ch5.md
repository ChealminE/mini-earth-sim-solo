# Guide to Best Practices for Ocean CO₂ Measurements — Chapter 5 Physical and thermodynamic data

- 발행: Dickson, A. G., Sabine, C. L. and Christian, J. R. (Eds.) (2007) PICES Special Publication 3, 191 pp.
- 원본: NOAA NCEI 해양 탄소 자료 시스템의 Guide_all_in_one.pdf — 2026-12-11 받음
- 왜 이 자료로 대조했나: Weiss (1974)·Lueker et al. (2000) 원 논문은 출판사 누리집의 자동 접속 차단(CAPTCHA)으로 받지 못했다.
  이 지침서는 해수 탄산계 측정의 표준 지침서로, 두 논문의 식을 그대로 실어 권장한다.

## 5장 12쪽 (PDF 187쪽) — 7.1 해수의 CO₂ 용해도, 식 (30)
이미지: Dickson_2007_ch5_p12.jpg

ln(K0/k°) = 93.4517(100/T) − 60.2409 + 23.3585 ln(T/100) + S[0.023517 − 0.023656(T/100) + 0.0047036(T/100)²]  (Weiss, 1974)
검산값: S = 35, t = 25 °C에서 ln(K0/k°) = −3.5617. 단위 mol kg-soln⁻¹ atm⁻¹.

## 5장 13~14쪽 (PDF 188~189쪽) — 7.2.3 탄산, 식 (40)·(43)
이미지: Dickson_2007_ch5_p14.jpg

log10(K1/k°) = −3633.86/(T/K) + 61.2172 − 9.67770 ln(T/K) + 0.011555 S − 0.0001152 S²  (Lueker et al., 2000)
log10(K2/k°) = −471.78/(T/K) − 25.9290 + 3.16967 ln(T/K) + 0.01781 S − 0.0001122 S²  (Lueker et al., 2000)
검산값: S = 35, t = 25 °C에서 log10(K1/k°) = −5.8472, log10(K2/k°) = −8.9660. total 수소 이온 척도.

## 앱과 대조 (js/earth-model.js carbonateConstants)
- K0: 같은 계수(앱은 exp 꼴). 25 °C·S 35 → ln K0 = −3.5617 (일치)
- pK1·pK2: 위 식의 부호를 바꾼 꼴. → log10 K1 = −5.8472, log10 K2 = −8.9660 (일치)
