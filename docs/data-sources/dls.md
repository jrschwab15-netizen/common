# DLS exports

Use the [Massachusetts DLS Schedule A General Fund report](https://dls-gw.dor.state.ma.us/reports/rdPage.aspx?rdReport=ScheduleA.GenFund_MAIN) and the relevant DLS Databank tax, levy, reserves, debt and credit exports. Save each original privately. For each report normalize one UTF-8 CSV with town, fiscal_year and the applicable columns below. Use whole dollars, rates per thousand and published bond grades. Leave omissions empty. Exclude public safety categories.

- `residential` for Residential tax per $1,000
- `commercial` for Commercial tax per $1,000
- `industrial` for Industrial tax per $1,000
- `personal` for Personal property tax per $1,000
- `single_family_bill` for Average single-family bill
- `levy` for Tax levy
- `levy_limit` for Levy limit
- `free_cash` for Free cash
- `stabilization` for Stabilization balance
- `debt` for Outstanding debt
- `bond_rating` for Bond rating
- `operating_budget` for Operating budget
- `general_government` for General government
- `education` for Education
- `public_works` for Public works
- `human_services` for Human services
- `culture` for Culture and recreation
- `fixed_costs` for Fixed costs
- `assessments` for Intergovernmental assessments
- `other_spending` for Other spending
- `debt_service` for Debt service
- `expenditures` for General fund expenditures

Run `python scripts/import-ma-dls-databank.py normalized.csv --original report.xlsx --url "$REPORT_URL" --retrieved YYYY-MM-DD > output/dls.sql`. Inspect counts against the export, check both hashes and apply to staging. Publish checked records by data_source_id only. The importer recognizes all 351 names and orders the pilot first. Comparisons need at least three published observations in the same year, government form and population band. No exports are bundled here.
