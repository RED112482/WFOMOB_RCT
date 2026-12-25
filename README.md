# RCT — Rip Current Tool
Independent research prototype for the Alabama and northwest Florida coast. Not an official NOAA/NWS forecast or a substitute for official beach advisories.

## Run
Open index.html in a modern browser served over HTTP(S), or enable GitHub Pages from Settings > Pages > Deploy from a branch > main > / (root). No keys or NOAA internal authentication required. Live browser/API compatibility has not yet been verified.

## v0.1
- Nine provisional offshore sampling locations; all seaward normals initially 180 degrees, pending shoreline GIS review.
- NWS raw grid data via /points and forecastGridData; CO-OPS hourly astronomical tide predictions in UTC and meters MSL using regional proxy stations.
- Native valid intervals sampled at hourly timestamps over 144 hours; no gap filling; unknown units and unavailable values remain missing.
- Hs²T qualitative energy proxy (not a physical nearshore flux; period definition may differ from energy period); relative wave approach angle; CSV export.
- No probability or Low/Moderate/High classifications. NDFD grids are not necessarily NWPS 5-m contour data. Tide predictions exclude surge and setup.

## Science and development roadmap
1. Request MOB RCMOS predictor definitions, fitted coefficients, seasonal/site thresholds, training data and independent verification from MDL.
2. Obtain documented public NWPS point data and national rip probability feed; compare against MOB surf matrices. Verify native depths, direction conventions, units, model runs and water-level datum.
3. Survey representative open-coast shoreline normals and beach morphology; replace proxy tide sites with appropriate local water levels; add wave partitions, observed buoy data and recent wave-event history.
4. Collect timestamped lifeguard hazard observations, including explicit non-event observations and observation effort. Rescue counts alone are exposure-dependent. Archive as-issued guidance, avoiding hindsight leakage.
5. Fit locally calibrated logistic baseline, compare with national NWPS and RCMOS, use blocked event/season/year validation, reliability diagrams, Brier score, ROC/precision-recall and threshold contingency tables. Separate tuning and independent test sets. Do not operationalize until local science/operations review.
6. Add experimental calibrated probabilities only when justified, with missing-data and out-of-domain flags.

## References
- MDL RCMOS: https://vlab.noaa.gov/web/mdl/rip-current-observation-and-prediction
- Moulton et al. (2017), Comparison of Rip Current Hazard Likelihood Forecasts with Observed Rip Current Speeds: https://journals.ametsoc.org/abstract/journals/wefo/32/4/waf-d-17-0076_1.xml
- 2024 NOAA hazard likelihood evaluation: https://journals.ametsoc.org/view/journals/wefo/39/7/WAF-D-23-0181.1.xml
- NWPS: https://www.emc.ncep.noaa.gov/emc/pages/numerical_forecast_systems/nwps.php
- MOB matrices: https://www.weather.gov/mob/surfmatrices
- APIs: https://www.weather.gov/documentation/services-web-api and https://api.tidesandcurrents.noaa.gov/api/dev
