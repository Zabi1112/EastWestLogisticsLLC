# Combined carrier earnings

In the existing earnings Apps Script project, replace the script with the full google-apps-script/carrier-earnings.gs file. Remove any separate auditCarrierEarningsDates function. Run setupCarrierSources as the deployment owner and authorize it. Bookmark the private spreadsheet URL in the execution log. Running setup again returns the same link.

Run validateCarrierEarnings. For errors run auditCarrierEarningsDates to locate invalid rows and future dates. Use Deploy > Manage deployments > Edit > New version > Deploy on the existing web app. Keep its /exec URL. Only combined totals and counts are public.

## Adding carriers

Keep the settings spreadsheet restricted to trusted administrators. Anyone who can edit it can choose which accessible sheets contribute to the public totals. Give the deploying Google account read access to each carrier spreadsheet.

In Sources add one row per tab. Paste the full tab URL including gid in A, MD (month-day) or DM (day-month) in B, the year for dates without a year in C, and the header row (default 3) in D. Fill B through D before pasting the URL. Clear the URL to disable a tab. Duplicate tabs are rejected. Each load row is counted separately, so avoid overlapping lists.

The reader finds Date, Booking Rate and Update Status by header name and counts DONE only. Other columns including Load Number and Booking Status are ignored. Display dates in the selected order or as YYYY-MM-DD. Use visible four-digit years for tabs spanning multiple years.

The website refreshes every minute while visible. Changes to Sources need no redeployment.

The weekly reports run Monday-Sunday, including weeks spanning months or years. Monthly reports use calendar months; chart buckets cover dates 1-7, 8-14, 15-21, 22-28, and the remaining dates. The newest recorded period is selected initially; older periods can be selected. Periods without recorded DONE loads are not synthesized. Blank prefilled DONE rows are ignored. Missing/invalid dates or rates on other DONE rows fail the report rather than publish misleading partial totals. Negative/ambiguous rates must be resolved in the source before publishing. Zero rates are valid.
