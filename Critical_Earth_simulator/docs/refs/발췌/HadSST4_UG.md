# HadSST.4.2.0.0 Product User Guide

- 발행: Met Office Hadley Centre (2026), https://www.metoffice.gov.uk/hadobs/hadsst4/documentation/HadSST.4.2.0.0_product_user_guide.pdf
- 원본: 24쪽 PDF — 2026-12-11 받음. Open Government Licence v3

## PDF 2쪽 — 라이선스
"The following products are available from https://www.metoffice.gov.uk/hadobs/hadsst4/ under the Open Government Licence v3"
(연·월 지역 평균 시계열 CSV 포함). 편차 기준: 1961–1990 평균, 수심 20 cm 수온을 대표.

## PDF 13쪽 — 시계열 CSV 열 설명
이미지: HadSST4_UG_p13.jpg

- anomaly: 1961–1990 대비 SST 편차 (K)
- total_uncertainty: 모든 불확도(비상관 측정·표집·상관 측정·편향 보정·공간 범위)를 합한 1σ (K)
- lower/upper_bound_95pct_bias_uncertainty_range: 앙상블 2.5 %·97.5 % 한계(편향 불확도만)

## 앱과의 관계
앱은 anomaly 열만 쓴다. 95 % 열은 편향 불확도만이라 쓰지 않았는데, total_uncertainty가 1σ로 확인되었으므로
전체 불확도 95 % 띠(±1.96σ)를 그릴 수 있다(그릴지는 따로 정한다).
