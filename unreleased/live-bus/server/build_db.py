#!/usr/bin/env python3
"""מסד נתונים אחד (SQLite) מכל הנתונים של הכלים באתר, בשביל בוחני.

בוחני (bochani_ai.py) כותב עליו שאילתות SQL לקריאה בלבד, וכך יכול לחשב סיכומים
והשוואות שלא מופיעים באתר. נבנה מחדש מדי יום וכשמתגלים עדכונים בקבצים שהאתר עצמו מפרסם.

שימוש: python3 build_db.py /var/lib/kav-live/bochani.db
SCHEMA למטה הוא גם התיעוד שבוחני מקבל, ולכן כל עמודה מתוארת בו.
"""
import fcntl
import datetime
import gzip
import hashlib
import fnmatch
import json
import math
import os
import re
import sqlite3
import sys
import time
import urllib.parse
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

SITE = os.environ.get('BOCHANI_SITE', 'https://kavbochan.app/')

SCHEMA = """
-- Dates are ISO text (YYYY-MM-DD) unless noted. Operator names are Hebrew as published (e.g. 'אגד', 'דן', 'אלקטרה אפיקים').
-- A bus line is identified by makat (MOT line id, same for both directions) and route_id (GTFS route = one direction/variant).
-- "line" is the published number ('480', '1', '794'); the same number exists in many cities and operators.

CREATE TABLE meta (dataset TEXT PRIMARY KEY, source TEXT, period_from TEXT, period_to TEXT, updated TEXT, note TEXT);
-- Where each table comes from (tool on the site) and the period it covers. Always cite this in answers.

CREATE TABLE vehicles (plate TEXT, operator TEXT, first_seen TEXT, last_seen TEXT, year INTEGER, model TEXT, type TEXT,
  propulsion TEXT, electric INTEGER, odometer_km INTEGER, seats INTEGER, made_in TEXT, service TEXT, size TEXT, region TEXT,
  trips_per_day REAL, active_days INTEGER, total_trips INTEGER, km_per_day REAL, km_measured INTEGER, lines_count INTEGER,
  cancel_reason TEXT, cancel_date TEXT, final_cancel_date TEXT, armor TEXT, in_registry INTEGER, contractor INTEGER, active INTEGER);
-- צי הרכבים: every bus seen on lines; one row per plate per operator (a bus that moved between operators has two rows).
--   "How many buses" in total = COUNT(DISTINCT plate), never COUNT(*). Per operator COUNT(*) is fine (say a bus that moved is counted in both).
-- first_seen/last_seen: first/last day it broadcast on a line. year: model year from the licensing registry.
-- type: licensing category ('צבורי עירוני' urban, 'צבורי בין-עירוני' intercity, 'צבורי עיר מפרק' articulated, 'זעיר צבורי' minibus, 'צבורי להסע מיוחד' special transport...).
-- "Active" (as on the site) = last_seen within N days of meta.updated for dataset 'vehicles' (N in meta.note). max(last_seen) can lag
-- behind meta.updated when the broadcast feed stalls: say so when it does.
-- From MOT's official fleet registry (NULL when the plate is not in it): propulsion ('דיזל','חשמל','גז טבעי דחוס'), electric (1/0),
-- odometer_km (last reported), seats, made_in (country), service ('עירוני'/'בינעירוני'...), size ('אוטובוס','מפרקי'...), region (operating cluster).
-- trips_per_day = average trips per active day; active_days / total_trips = days it ran and trips it made, as measured by the site.
-- km_per_day / km_measured = ROUGH estimate of km driven (line lengths x trips), lines_count = distinct lines it was seen on.
-- cancel_reason ('פרוק' scrapped, 'הפקדה' deposited, 'אובדן גמור' total loss, 'הפקדת סוחר', 'העברה לרשפ' moved to the Palestinian Authority,
-- 'העברה לחו"ל'), cancel_date = licence cancellation; final_cancel_date = final cancellation. armor = 'ירי' bullet-proof, 'אבנים' stone-proof, 'ירי ואבנים'.
-- in_registry = 1 if the plate is in MOT's official fleet registry of the bus companies ("ציי רכב אוטובוסים").
-- active = 1 exactly as the fleet tool counts "פעיל": last_seen within retire_days of meta.updated. Use it, not your own window.
-- contractor = 1 for a רכב קבלן exactly as the fleet tool counts it: by the vehicle type in the licensing registry only
-- (shuttle/special transport, tour or private); 0 for any other type; NULL when no type is recorded = unknown, say "לא ידוע".
-- Contractor share of an operator's trips: join line_vehicles on plate and operator.
-- vehicles is filled from the fleet scan; when max(last_seen) lags (meta), newer buses exist only in line_vehicles / fleet_daily: check there
-- before saying a plate does not exist or a bus stopped running.

CREATE TABLE operators (operator TEXT, ref TEXT);
-- Operator names in the fleet data and their numeric id on the site (used for links; not needed in answers).

CREATE TABLE suspect_data (check_id TEXT, check_title TEXT, explanation TEXT, plate TEXT, operator TEXT, model TEXT, details TEXT);
-- צי הרכבים · נתונים חשודים (fleet/#m=suspect): vehicles whose registry values contradict each other or are implausible
-- (odometer too high, seats or size that don't fit, driving after cancellation, seen before its model year...). details = JSON of the values.
-- Before quoting a vehicle's odometer, seats, size or year, or ranking by them, exclude or flag plates listed here.

CREATE TABLE line_fleet (operator TEXT, line TEXT, cities TEXT, vehicles INTEGER, trips INTEGER, electric_vehicles INTEGER, electric_trips INTEGER, new_vehicles INTEGER, new_trips INTEGER);
CREATE TABLE line_fleet_models (operator TEXT, line TEXT, cities TEXT, model TEXT, vehicles INTEGER, trips INTEGER);
-- צי הרכבים · לפי קו: distinct vehicles and trips per line over the period in meta. cities = the line's cities ('רכסים', 'ירושלים ↔ תל אביב יפו').
-- new_* = vehicles of model year >= the year in meta.note. A vehicle that ran several lines is counted in each line, so SUM over lines
-- double-counts vehicles: for fleet totals per operator use the vehicles table.

CREATE TABLE city_vehicles (plate TEXT, operator TEXT, city TEXT, months TEXT, last_month TEXT);
-- צי הרכבים · עיר: which vehicles ran in which city (a city on the lines they drove), from the fleet tool's city page.
-- months = comma list 'YYYY-MM' of the months the vehicle ran there, last_month = the latest. CAUTION: only the months listed
-- in meta.note for city_vehicles are measured per city; for other months the site only knows the vehicle was active
-- somewhere, so monthly counts per city are reliable only for the measured months (say so when using other months). This IS the link between a
-- plate and a city: "which buses ran in קרית מלאכי lately" = city_vehicles WHERE city=... ORDER BY last_month DESC, joined
-- to vehicles on plate (and operator) for model/year. Per-line plates: table line_vehicles.

CREATE TABLE line_vehicles (month TEXT, operator TEXT, line TEXT, cities TEXT, makat TEXT, origin_city TEXT, dest_city TEXT, plate TEXT, trips INTEGER);
-- צי הרכבים · לפי קו, with plates: which bus made how many trips on which line each month (months and days in meta; the last month is partial).
-- The link plate <-> line: "which buses ran line 1 in Eilat in November", "which lines did bus X drive this month".
-- Covers recent months only and is newer than vehicles.last_seen when the fleet scan lags. Join vehicles on plate for model/year.
-- One row per route variant (direction/alternative), so a line has several rows per plate: SUM(trips) GROUP BY plate (or line, cities).
CREATE TABLE line_departures (month TEXT, operator TEXT, line TEXT, cities TEXT, makat TEXT, departure TEXT, trips INTEGER, electric_trips INTEGER, models TEXT);
-- Per planned departure time of a line (last two months only): trips seen that month, how many by electric buses, and models used ('model: trips; ...').
-- "Which trip of line X is usually electric / articulated".
CREATE TABLE vehicle_lines (plate TEXT, operator TEXT, line_ref TEXT, makat TEXT, line TEXT, cities TEXT, first_month TEXT, last_month TEXT);
-- Long-term history: every line a bus was seen on since 2024-05 and the first/last month (gaps not shown). line/makat NULL = an old line id
-- that no longer exists. Measured months are in meta.note.

CREATE TABLE fleet_daily (date TEXT, weekday TEXT, operator TEXT, vehicles INTEGER);
CREATE TABLE fleet_daily_city (date TEXT, city TEXT, vehicles INTEGER);
-- כל ידע · צי יומי: how many distinct buses broadcast on lines each day, nationally per operator and per city (a bus counts in each city
-- it passed). operator = '*' is the national total. weekday = 0 Sunday … 6 Saturday.
CREATE TABLE fleet_daily_plates (date TEXT, weekday TEXT, plate TEXT, cluster TEXT, cluster_operators TEXT);
-- Which bus ran on which day (and in which operating cluster): per-day questions about specific buses, e.g. contractor buses
-- per weekday = JOIN vehicles ON plate WHERE vehicles.operator=... AND contractor=1, COUNT(DISTINCT plate) GROUP BY date, then
-- average by weekday group (0-4 Sun-Thu, 5 Fri, 6 Sat). cluster_operators = operators of that cluster (a plate's operator is in vehicles / line_vehicles).
-- Contractor and shared buses also drive for other operators: to count them for one operator add cluster_operators LIKE '%<operator>%'.

CREATE TABLE routes (route_id TEXT PRIMARY KEY, makat TEXT, line TEXT, long_name TEXT, operator TEXT, direction TEXT, alternative TEXT, gtfs_route_type TEXT, cluster TEXT, line_type TEXT, sub_area TEXT, origin_city TEXT, dest_city TEXT);
-- Catalog of routes in the reliability index (mostly buses; ~550 rows are rail or other modes with empty line/line_type).
-- rd for line_history and lines_catalog = makat||'-'||direction||'-'||alternative. long_name = 'origin stop-origin city<->dest stop-dest city-code'. line_type: 'עירוני'/'בינעירוני'/'אזורי'...

CREATE TABLE route_reliability (period TEXT, route_id TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER,
  arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER,
  dep_early INTEGER, dep_on_time INTEGER, dep_late_5_10 INTEGER, dep_late_10_20 INTEGER, dep_late_20 INTEGER);
-- כל ידע, per route, period '7' or '30' (last 7/30 days, dates in meta).
-- seen_trips = trips seen in the real-time data (not necessarily all that ran: a silent device also counts as not seen).
-- arr_* = arrivals at stops; dep_* = departures from the first stop. early = more than 2 min early; on_time = up to 2 min early and up to 5 min late.
-- On-time share = arr_on_time / measured_arrivals; departure on-time share = dep_on_time / (sum of dep_*).

CREATE TABLE operator_reliability (period TEXT, operator TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER,
  arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER,
  dep_early INTEGER, dep_on_time INTEGER, dep_late_5_10 INTEGER, dep_late_10_20 INTEGER, dep_late_20 INTEGER);
CREATE TABLE city_reliability (period TEXT, city TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER, arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER);
CREATE TABLE operator_daily (date TEXT, operator TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER,
  arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER,
  dep_early INTEGER, dep_on_time INTEGER, dep_late_5_10 INTEGER, dep_late_10_20 INTEGER, dep_late_20 INTEGER);
CREATE TABLE route_daily (date TEXT, route_id TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER,
  arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER,
  dep_early INTEGER, dep_on_time INTEGER, dep_late_5_10 INTEGER, dep_late_10_20 INTEGER, dep_late_20 INTEGER,
  avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL);
CREATE TABLE city_daily (date TEXT, city TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER, arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER);
-- route_daily: one line (route_id, JOIN routes for line/operator/cities) per day, the same as choosing a day in כל ידע.
-- operator_daily / city_daily: the same figures per single day, for the days of the 30-day period. Use them for any split the period tables
-- do not have: weekday vs Friday vs Saturday per operator or city (strftime('%w', date): 5 = Friday, 6 = Saturday), one week vs another,
-- a specific date. Sum the counts over the days, then divide (on time % = SUM(arr_on_time)*100.0/SUM(measured_arrivals)); summed over all
-- the days they equal operator_reliability / city_reliability of period '30'. Holidays and holiday eves count as their weekday here;
-- say so when one falls in the days you use. meta says how many of the 30 days were loaded.
CREATE TABLE daily_reliability (date TEXT, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER,
  arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER,
  dep_early INTEGER, dep_on_time INTEGER, dep_late_5_10 INTEGER, dep_late_10_20 INTEGER, dep_late_20 INTEGER);
-- Same measures nationally, per day since the index started.

CREATE TABLE hourly_reliability (period TEXT, hour INTEGER, measured_arrivals INTEGER, on_time INTEGER);
CREATE TABLE route_hourly (period TEXT, route_id TEXT, hour INTEGER, measured_arrivals INTEGER, on_time INTEGER);
-- Same per route and hour of day (planned hour). On-time share = on_time / measured_arrivals.
CREATE TABLE route_extra (period TEXT, route_id TEXT, avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL,
  reached_end INTEGER, part_way INTEGER, start_only INTEGER, static_only INTEGER, bunch_pairs INTEGER, bunched INTEGER, double_gaps INTEGER,
  planned_size TEXT, size_compared INTEGER, smaller INTEGER, larger INTEGER);
CREATE TABLE group_extra (period TEXT, scope TEXT, name TEXT, avg_delay_min REAL, bunch_pairs INTEGER, bunched INTEGER, double_gaps INTEGER);
CREATE TABLE route_regularity (period TEXT, route_id TEXT, runs INTEGER, scheduled_wait_min REAL, actual_wait_min REAL, excess_wait_min REAL);
CREATE TABLE operator_rt_quality (period TEXT, operator TEXT, reports INTEGER, stale_share REAL, future_share REAL);
CREATE TABLE validations_operator (month TEXT, operator TEXT, scheduled_trips INTEGER, seen_trips INTEGER, unseen_trips INTEGER, unseen_ran INTEGER, unseen_none INTEGER);
CREATE TABLE validations_line (month TEXT, makat TEXT, direction TEXT, line TEXT, operator TEXT, scheduled_trips INTEGER, seen_trips INTEGER, unseen_ran INTEGER, unseen_none INTEGER, validations_per_trip REAL);
-- route_regularity (from 30.12.2026, frequent lines only, scheduled every 15 min or less): average wait of a passenger who arrives at a random
-- time = sum(h^2)/(2*sum(h)) over the gaps h between buses, by the timetable and by the actual arrivals; excess_wait_min = actual - scheduled.
-- operator_rt_quality (from 30.12.2026): every minute, each bus's report time vs the Ministry's response time. stale_share = reports 5+ min
-- old (the device on the bus sent no new position; counted every minute it repeats); future_share = device clock more than 1 min ahead.
-- validations_* (monthly, Rav-Kav validations from data.gov.il vs trips our index did not see): unseen_ran = unseen trips the day's validations
-- account for (probably ran, the device did not transmit); unseen_none = unseen trips without validations (probably did not run). An estimate.
-- route_extra: average/median/90th percentile arrival delay (minutes, negative = early); seen trips split by how far they were tracked
-- (reached_end = to the last stop, part_way, start_only, static_only = broadcast but did not move: a trip that vanished mid-route);
-- bunching (התקבצות): bunch_pairs = consecutive trip pairs checked, bunched = arrived together, double_gaps = followed by a double gap;
-- vehicle size: planned_size, size_compared trips, smaller/larger than planned. group_extra: the same for scope 'operator','city','region'.
-- כל ידע לפי שעה ביום (0-23), כל הארץ: on_time / measured_arrivals.
CREATE TABLE region_reliability (period TEXT, region TEXT, district TEXT, routes INTEGER, scheduled_trips INTEGER, seen_trips INTEGER, measured_arrivals INTEGER,
  arr_early INTEGER, arr_on_time INTEGER, arr_late_5_10 INTEGER, arr_late_10_20 INTEGER, arr_late_20 INTEGER,
  dep_early INTEGER, dep_on_time INTEGER, dep_late_5_10 INTEGER, dep_late_10_20 INTEGER, dep_late_20 INTEGER);
-- כל ידע לפי אזור (e.g. 'ירושלים והסביבה', 'נצרת והעמקים') and district (מחוז). routes = number of route variants (מסלולים: one per direction/alternative),
-- not lines; say "מסלולים" as the site does.

CREATE TABLE city_speed (city TEXT, population INTEGER, samples INTEGER, hour INTEGER, weekday_kmh REAL, friday_kmh REAL);
-- איפה האוטובוס נתקע: average bus speed (km/h) in each town per hour of day, Sunday-Thursday and Friday (period in meta).
-- NULL = too few samples that hour. Slowest = lowest kmh.
CREATE TABLE dep_hourly (route_id TEXT, hour INTEGER, scheduled INTEGER, seen INTEGER, measured INTEGER, early INTEGER, on_time INTEGER, late INTEGER);
-- כל ידע, דוח יציאות: departures from the first stop by scheduled hour (0-23), per route_id (join routes for operator / line / city),
--   summed over the last 30 days. early = left more than 2 min before schedule, on_time = up to 2 min early to 5 min late, late = more than
--   5 min late (same as the site's "יציאה מוקדמת" / "דוח יציאות" tabs). seen = trip was observed at all; measured = departure measured.
CREATE TABLE operator_departure_hour (service_date TEXT, service_hour INTEGER, operator TEXT, scheduled INTEGER, seen INTEGER, unseen INTEGER);
-- Scheduled origin hour. seen = trip matched anywhere, NOT raw SIRI in that hour. No match does not prove outage or cancellation.
-- Exclude NULL operators for operator analysis. Share among unseen = 1.0*sum(case when seen=0 then unseen else 0 end)/nullif(sum(unseen),0).
-- For network silence group all rows by service_date,service_hour having sum(seen)=0. Report tiny samples separately.
CREATE TABLE origin_headways (route_id TEXT, service_hour INTEGER, planned_pairs INTEGER, measured_pairs INTEGER, reversed_pairs INTEGER,
  planned_median_sec REAL, observed_median_sec REAL, long_gaps INTEGER);
-- Adjacent scheduled origin departures 1–15 min apart by second scheduled hour, pooled over meta dates. Paired medians and long_gaps
-- (>2x own planned gap) use measured non-reversed pairs only. Show sample size and coverage, never extrapolate to intermediate stops.
CREATE TABLE street_speed (city TEXT, street TEXT, segments INTEGER, samples INTEGER, lat REAL, lon REAL, weekday_kmh REAL, friday_kmh REAL,
  slowest_hour INTEGER, slowest_kmh REAL, weekday_hours TEXT, friday_hours TEXT);
-- איפה האוטובוס נתקע, by street: bus speed on each named street of each town (same period as city_speed). weekday_kmh / friday_kmh =
--   average over 06:00-21:00; slowest_hour/slowest_kmh = the slowest weekday hour between 06:00 and 21:00; weekday_hours / friday_hours = 24 comma-separated
--   hourly km/h (empty = too few samples). lat/lon = middle of the street's measured segments: to find which lines use a slow street,
--   join stops (lat/lon) within ~150 m and then line_stops. Only streets with at least 6 measured weekday hours. Very low speeds
--   (under ~5 km/h) are often terminals or layover spots where buses wait, not traffic: say so when one tops a list.

CREATE TABLE stops (stop_code TEXT PRIMARY KEY, name TEXT, city TEXT, lat REAL, lon REAL);
CREATE TABLE line_stops (makat TEXT, stop_code TEXT, city TEXT, stop_name TEXT);
-- stops: every bus stop. line_stops: which stops each line (makat, both directions together, no order) serves; a stop can
-- repeat for the same makat, so use COUNT(DISTINCT ...).
-- Overlap between lines = shared stop_codes. Stop by name: stops.name LIKE '%...%' AND city. Codes are the public stop codes.

CREATE TABLE kavpach_lines (makat TEXT, line TEXT, direction TEXT, origin_city TEXT, dest_city TEXT, district TEXT, line_type TEXT,
  category TEXT, operator_group TEXT, distance_km REAL, weekly_trips INTEGER, weekly_km REAL, bus_size TEXT);
-- kavpach_lines: category = service kind (סדיר / תלמידים / מזינים / לילה ...), operator_group = the efficiency group the
-- קו פח tool compares the line within (not an operator name). direction 3 exists (circular or extra variant).
CREATE TABLE kavpach_scores (group_key TEXT, makat TEXT, line TEXT, category TEXT, origin_city TEXT, dest_city TEXT, district TEXT,
  score INTEGER, raw_score INTEGER, flagged INTEGER, removed INTEGER, removed_date TEXT, uncounted INTEGER, avg_riders REAL, avg_peak REAL,
  weekly_trips INTEGER, weekly_km INTEGER, low_km INTEGER, deadhead_hours REAL, avg_cost REAL, cost_benchmark REAL, cost_ratio REAL);
-- kavpach_scores: the קו פח efficiency card of each line group, as the tool computes it with its default settings on the build day
-- (data-lines.json). score 0-100 after protections; flagged = 1 when score >= 25, the tool's default threshold, i.e. the line is on
-- the "קווים לא יעילים" list. removed = 1: the line no longer exists in the licensing (shown as "בוטל", left out of area and saving
-- totals), removed_date = since when. uncounted = 1: riders are not counted (Eilat pre-booked lines), so riders and cost mean nothing.
-- avg_riders = boardings per trip (weighted by trips); avg_peak = most on board at once; weekly_km = km per week;
-- low_km = km per week of trips with fewer riders than the category threshold (not empty deadhead km; deadhead_hours = weekly
-- hours of empty runs); avg_cost = operating cost per passenger in ₪ (plain average over the line's trips), cost_benchmark = the
-- average of its category, cost_ratio = avg_cost / cost_benchmark.
-- One row per makat, but a group can hold 2 makats with the group's totals on each row: count and sum per DISTINCT group_key.
-- Line numbers here have no letter suffix (makat 49010 is "10" and also covers 10א): such a figure belongs to all lines of the makat.
CREATE TABLE golden_scores (group_key TEXT, makat TEXT, line TEXT, category TEXT, origin_city TEXT, dest_city TEXT, district TEXT,
  score INTEGER, listed INTEGER, school INTEGER, pts_trips REAL, pts_km REAL, pts_cost REAL, pts_riders REAL, pts_peak REAL, pts_volume REAL,
  weekly_trips INTEGER, avg_riders REAL, avg_peak REAL, weekly_riders INTEGER, cost_ratio REAL);
-- הקו המוזהב (golden, inside קו פח): the excellent lines, frequent + full + efficient. Rebuilt here from the site's formula with its
-- default settings, so the list can differ from the site page by a line or two; for the exact list point to the page (suggest_link).
-- Only lines past the entry gates (>= 30 trips a week, average riders AND average peak >= 25 scaled to vehicle capacity/50) appear.
-- score 0-100 = the six parts below over their maximum (100): pts_trips (0-20, share of trips that are not weak), pts_km (0-15, km on
-- trips that are not weak), pts_cost (0-20, cost per passenger vs category average: full at half the average), pts_riders (0-15,
-- average riders 25->100 scaled), pts_peak (0-10, average peak 25->55 scaled), pts_volume (0-20, weekly riders 2,000->60,000 log scale).
-- listed = 1 when score >= 60, i.e. shown on the page. school = 1: student line, shown in a separate list on the page.
-- Ranking ("first place", "top 10"): ORDER BY score DESC within school = 0 (regular list) or school = 1. One row per makat as in
-- kavpach_scores: count and rank per DISTINCT group_key.
CREATE TABLE schedule (makat TEXT, direction TEXT, departure TEXT, days TEXT, avg_riders REAL, peak_load REAL, trips INTEGER);
-- קו פח: planned departures of each line with MOT ridership per trip. days = digits 1-7 (1 = Sunday, 6 = Friday, 7 = Saturday),
-- e.g. '12345' = Sun-Thu. Departures 00:00-03:59 are late-night trips at the end of the service day: the last trip of a
-- day is the latest of them if any, otherwise max(departure). avg_riders = average boardings per trip, peak_load = most passengers on board at once, trips = scheduled trips per WEEK
-- at this departure time (one per day in days), not per day. Trips per day: count rows whose days contain that digit.
-- Sum avg_riders over a line's weekly trips only with care: these are averages per departure.

CREATE TABLE fare_bands (band TEXT, km_from REAL, km_to REAL, bus REAL, train REAL, daily REAL, daily_train REAL, monthly_bus REAL, monthly_train REAL);
-- תעריפי הנסיעה (₪): the price depends on the air distance between boarding and alighting stop (tool fare_estimate computes it).
-- bus/train = single ride, daily = חופשי יומי, daily_train = חופשי יומי + רכבת, monthly_* = חופשי חודשי. NULL = no such ticket.
-- Exceptions (meta.note): Eilat ~15% cheaper (no VAT), periphery cap, some lines with a flat fare. For an exact price point to fares/.

CREATE TABLE rail_station_daily (date TEXT, station_code TEXT, station TEXT, rides INTEGER, measured INTEGER, on_time_share REAL, avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL);
CREATE TABLE rail_segment_gain (date TEXT, line TEXT, from_code TEXT, from_station TEXT, to_code TEXT, to_station TEXT, trains INTEGER, avg_gain_min REAL, added_min REAL, share_over_2min REAL, max_gain_min REAL, net_min REAL);
-- רכבת "איפה נצבר איחור" (rail/, מהמעקב דקה-אחר-דקה): per day and segment between two consecutive stations, how much delay trains added
-- in it (including the stop at its first station). line NULL = all lines together, otherwise one line (e.g. 'נהריה ← באר שבע מרכז').
-- avg_gain_min = net average per train: delay added minus time made up (negative = trains caught up); net_min = the same as a total
-- (net_min = avg_gain_min × trains). added_min = minutes LOST only: a train that made time up counts as 0, so added_min / trains is always
-- larger than avg_gain_min — never quote them as if one were total and the other average. To rank segments use avg_gain_min (or
-- share_over_2min), not a total, which grows with the number of trains. share_over_2min = share of trains that added more than 2 min. Last ~60 days.
CREATE TABLE rail_cut (date TEXT, train TEXT, line TEXT, at_code TEXT, at_station TEXT, minute REAL, kind TEXT);
-- trains that stopped in the middle of their route (kind 'silent' = stopped reporting), minute = minutes after midnight.
CREATE TABLE rail_hourly (date TEXT, hour INTEGER, rides INTEGER, measured INTEGER, on_time_share REAL, avg_delay_min REAL);

CREATE TABLE lightrail_daily (date TEXT, city TEXT, rides INTEGER, measured INTEGER, on_time_share REAL, early_share REAL, avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL);
CREATE TABLE lightrail_line_daily (date TEXT, city TEXT, line TEXT, rides INTEGER, measured INTEGER, on_time_share REAL, early_share REAL, avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL);
CREATE TABLE lightrail_station_daily (date TEXT, city TEXT, station_code TEXT, station TEXT, rides INTEGER, measured INTEGER, on_time_share REAL, early_share REAL, avg_delay_min REAL);
CREATE TABLE lightrail_segment_gain (date TEXT, line TEXT, from_station TEXT, to_station TEXT, trains INTEGER, avg_gain_min REAL, share_over_2min REAL, lost_min REAL, recovered_min REAL);
CREATE TABLE lightrail_cut (date TEXT, train TEXT, line TEXT, at_station TEXT, minute REAL, kind TEXT);
CREATE TABLE lightrail_dark (date TEXT, city TEXT, line TEXT, scheduled_rides INTEGER);
-- מדד אמינות הרכבת הקלה (light-rail/): ירושלים (כפיר) and גוש דן (תבל), per day. city 'הכל' in lightrail_daily = both together.
-- on_time_share = arrived at the last measured station up to 5 min late (early counts as on time); early_share = arrived more than 3 min
-- BEFORE the timetable (usually extra time padded into the timetable's last stretch; very common in גוש דן). line = 'city · קו N · from ← to'.
-- lightrail_cut.kind: 'silent'/'stuck' = the train stopped mid-route; 'feed' = suspected feed error (the train went on under another trip
-- label), not a real cancellation — never count 'feed' as cancelled. lightrail_dark = lines in the timetable that ran but sent no positions
-- that day (e.g. ירושלים 3 and 4), so they are not measured; say so when asked about them. ירושלים is counted only from 23.12.2026 (earlier broadcasts were partial), so compare cities with care until it has more days.

CREATE TABLE lines_catalog (rd TEXT PRIMARY KEY, makat TEXT, line TEXT, endpoints TEXT, operator TEXT, mode TEXT, last_change TEXT, last_change_date TEXT, change_kinds TEXT, historical_only INTEGER, wheelchair TEXT);
-- הקו בזמן: every line variant ever seen (rd = 'makat-direction-alternative'), back to 2003. mode: NULL = bus (most bus lines, including every current one), 'bus' = only old operator-website records, 'rail','taxi','lightrail','demand' = other modes.
-- last_change: kind of the latest event ('removed' = the line no longer runs, 'new', 'route', 'freq', 'stops-add', 'snapshot'/'baseline' = only recorded, no change).
-- wheelchair: 'accessible' / 'not accessible' from the national feed (same for all trips of the variant), NULL = not marked.
--   Lets you check accessibility for many lines at once: join routes ON lines_catalog.rd = routes.makat||'-'||routes.direction||'-'||routes.alternative
--   for city / line_type, and skip last_change = 'removed'.
-- change_kinds: comma list of all kinds of events in its history. Full history of one line: tool line_history(rd).
-- Old archive records have rd/makat like 'website…' or 'archive…' and historical operator names ('אגד תעבורה', 'ויאוליה'...):
-- joining lines_catalog to vehicles/routes by operator works for current lines only. endpoints has the long_name format.
-- ONE REAL LINE APPEARS UNDER SEVERAL rd: its current makat, older makats (often another operator, e.g. 'אגד תעבורה' before
-- 'דן בדרום'), 'archive2012…' rows = a snapshot of 7.7.2012 (last_change_date = 2012-07-07), and 'website…' rows = records from
-- operator websites (endpoints like 'לכיוון קרית מלאכי', date in last_change_date). line_history(rd) covers only that one rd.
-- So "since when / first recorded / what ran before" needs ALL rd with that line number whose endpoints mention the city:
-- the earliest date is the minimum over line_history first events and the archive/website last_change_date.

CREATE TABLE line_rishui (makat TEXT PRIMARY KEY, line_type TEXT, vehicle_size TEXT, since TEXT);
-- רישוי מערך האוטובוסים (data.gov.il, the licensing of each line by the Ministry of Transport), current state per makat, scanned daily by הקו בזמן.
-- line_type: the licensed type of the line: 'עירוני', 'בינעירוני', 'בינעירוני ממוגן אבן', 'בינעירוני ממוגן ירי' (armoured intercity), rarely 'לא ידוע קוד -1'. For all intercity use LIKE 'בינעירוני%'. vehicle_size: the licensed vehicle ('אוטובוס', 'מיניבוס', 'מפרקי', 'מידיבוס',
-- 'לא מוגדר' = the licence names no vehicle type). since: the date this state was first seen. 2022-01-01 / 2022-01-02 = the start of tracking, not a change date; a later date is when it changed.
-- Per makat, so it covers every direction and alternative of the makat. Join: lines_catalog.makat = line_rishui.makat, or routes.makat = line_rishui.makat.
-- Cross-checks it enables: lines marked 'not accessible' in lines_catalog.wheelchair against their licensed vehicle (e.g. urban lines with vehicle 'לא מוגדר'),
-- licensed size against the vehicles that actually ran (line_vehicles / vehicle_lines + vehicles). A mismatch is a data inconsistency to report, not a proven fact
-- about the buses; say which source says what.

CREATE TABLE line_changes (date TEXT, rd TEXT, makat TEXT, line TEXT, change TEXT, cities TEXT);
-- הקו בזמן: changes in the last 14 days. change in Hebrew ('שינוי מסלול', 'תחנות נוספו', 'הקו ירד', 'וריאנט חדש'...).

CREATE TABLE line_change_stops (date TEXT, rd TEXT, makat TEXT, line TEXT, action TEXT, stop_code TEXT, stop_name TEXT, seq INTEGER);
-- The stops behind line_changes: one row per stop added or removed in a change of the same period (action 'נוספה' / 'ירדה'),
-- seq = the stop's position in the version where it appears (new version for added, old for removed). JOIN line_changes
-- ON date, rd for the change kind and cities. No rows for a change = no stop was added or removed (a new or removed line,
-- a reorder or a drawing fix: see line_history). meta.note says how many line files could not be read.

CREATE TABLE ridership (makat TEXT, quarter TEXT, weekly_riders INTEGER, mot_recommendation TEXT);
-- Weekly boardings per line (makat, both directions together) per quarter, from MOT ridership data published by quarter
-- (quarters list in meta.note). weekly_riders NULL = no data that quarter. Line number/city: join routes on makat
-- (about 9% of makats are not in routes: discontinued lines). mot_recommendation: MOT's planning recommendation text when present.

CREATE TABLE rail_daily (date TEXT, rides INTEGER, measured INTEGER, on_time_share REAL, avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL);
CREATE TABLE rail_line_daily (date TEXT, line TEXT, rides INTEGER, measured INTEGER, on_time_share REAL, avg_delay_min REAL, median_delay_min REAL, p90_delay_min REAL);
-- מדד אמינות הרכבת: Israel Railways per day; line = 'origin ← destination' as on the site. on_time_share is 0..1.

CREATE TABLE alerts (id TEXT, cause TEXT, kind TEXT, title TEXT, starts TEXT, ends TEXT, operators TEXT, lines TEXT, removed_stops INTEGER, description TEXT);
CREATE TABLE alert_stops (id TEXT, stop_code TEXT, name TEXT, kind TEXT);
CREATE TABLE alert_lines (id TEXT, line TEXT, rd TEXT, makat TEXT, destination TEXT);
-- alert_stops: stops cancelled ('removed') or added as replacements ('added') by the alert. alert_lines: each affected line with its rd
-- (makat = first part), so lines can be told apart by city/operator. description = the full notice text.
-- הקו המודיע: service alerts as of meta.updated (refreshed every hour). starts/ends are full timestamps with time zone.
-- operators and lines are comma lists: filter with LIKE, not =.
-- Only current and future alerts: the Ministry feed's expired and deleted alerts are dropped before this table is built, so
-- "no alert here is past its end time" is our filter, not a fact about the feed. Past snapshots exist: every hourly version of
-- alerts/data/alerts.json is kept in the GitHub history of Transit-Freak/kav-bochan (since Oct 2026), not in this database.
-- Dates can be typos in the source (e.g. a stuck-bus alert from 14.1.2025 entered as 14.1.2030): if the date in the title
-- disagrees with starts, say so. The site hides alerts that start more than a year ahead.
-- starts/ends are the whole span. The exact hours it applies are in alert_periods (one row per time window).
CREATE TABLE alert_periods (id TEXT, starts TEXT, ends TEXT);
-- Time windows of each alert in Israel local time 'YYYY-MM-DD HH:MM' (e.g. daily 08:30–17:00 works). "In effect now" =
-- a row with starts <= now < ends; the current Israel time is given to you in the conversation.

CREATE TABLE upcoming_changes (id TEXT, eff TEXT, line TEXT, makat TEXT, operator TEXT, origin_city TEXT, dest_city TEXT, cities TEXT,
  kind TEXT, summary TEXT, stops_added INTEGER, stops_removed INTEGER, last_day TEXT);
-- מצגת לשינוי בקו: changes in the published GTFS that start soon or started recently (eff = effective date; window in meta):
-- new lines, route changes, timetable changes, holiday timetables. summary is the site's Hebrew description. cities = where the change is.
-- Changes already in effect also appear in הקו בזמן (line_changes / line_history). last_day = last day of a temporary change; for kind 'holiday'
-- (לו״ז לחג) the last holiday date. On the site a change that already started stays listed 14 days after eff; a holiday timetable stays
-- until 7 days after last_day, then drops off in the nightly update.

CREATE TABLE stop_events (stop_code TEXT, date TEXT, kind TEXT, name TEXT, city TEXT, old_name TEXT, new_name TEXT, moved_m INTEGER, lines TEXT);
-- הקו בזמן · history of every stop: kind 'new' (stop opened), 'del' (removed), 'renamed' (old_name → new_name), 'moved' (moved_m metres),
-- 'city' (city changed: old_name/new_name are the cities), 'platform' (platform number changed: new_name), 'pubdest' (published destination
-- sign changed). lines = lines serving it at the time (comma list).

CREATE TABLE platform_conflicts (station_code TEXT, station_name TEXT, city TEXT, platform TEXT, time TEXT, days TEXT, bus_count INTEGER,
  lines TEXT, operators TEXT);
-- רציף כפול (ratzif/) · origin-platform conflicts in the current timetable: two or more buses leave the SAME stop (platform) in the
-- same minute. One row per stop × minute × set of days. days = Hebrew day letters (א=Sunday … ש=Saturday, e.g. 'אבגדה' = Sun–Thu).
-- bus_count = buses leaving together that minute; lines = 'line → destination (count)' list. Departures at 00:00 are often not a real
-- time (the tool has a filter that hides them): say so when they matter. A terminal (מסוף) has several stop codes, one per platform/area:
-- never add up different station_code rows as if they were one stop. The tool's count per stop = COUNT(*) of its rows.
-- Counting per line or operator: lines and operators list everyone in that clash. A line's (or operator's) clashes = every row whose lines
-- (operators) contains it, whatever else is in the row; never group by the whole lines/operators string, which splits one line across groups.
-- lines looks like '61 → אזור תעשיה, עכו, 58 → תחנת הרכבת, כרמיאל': match a line number exactly with (', ' || lines) LIKE '%, 4 → %'
-- (plain LIKE '%4%' also catches 14, 40, 104...), and add the city or the destination when the number exists in several places.
-- Link: ratzif/#st=<station_code>.

CREATE TABLE feeder (day_kind TEXT, mode TEXT, station_code TEXT, station_name TEXT, train_dir_code TEXT, train_dir_name TEXT, toward_tlv INTEGER,
  line TEXT, operator TEXT, makat TEXT, line_from TEXT, line_to TEXT, line_role TEXT, main INTEGER,
  needs_update INTEGER, borderline INTEGER, ok INTEGER, to_check INTEGER, far INTEGER, median_min REAL, shift_min INTEGER);
-- הקו המזין (feeder/) · how well bus trips connect to trains at each rail station, measured from actual bus arrivals/departures.
-- day_kind 'wk' (Sun–Thu), 'fri', 'sat' (Saturday night); the days sampled for each are in meta (feeder_wk / feeder_fri / feeder_sat). mode 'to' = bus arrives and the passenger takes a
-- train; 'from' = passenger gets off a train and takes the bus. train_dir_code = the next (to) / previous (from) rail station, i.e. the
-- train direction; train_dir_name = where those trains go/come from; toward_tlv (mode 'to') 1 = trains toward Tel Aviv, -1 = away;
-- (mode 'from') 1 = trains arriving from Tel Aviv; 0 = the station is in TA.
-- Counts are bus trips SUMMED over all the sampled days of the day kind (as the site shows them); divide by the number of days in meta
-- for a per-day figure, and never compare wk with fri/sat totals directly. Categories: needs_update (דורש עדכון: wait too short/missed), borderline (גבולי), ok (תקין),
-- to_check (לבדיקה: wait too long), far (רחוק מרכבת: the wait to the nearest train, walk included, is 18-60 minutes; not counted as a connection; trips with no train within 60 minutes are not counted at all; the site's bands are needs_update 0-4 min, borderline 5-7, ok 8-12, to_check 13-17, far 18-60). Connections = needs_update+borderline+ok+to_check;
-- the tool's "% דורש עדכון" = needs_update / connections. median_min = median wait in minutes; shift_min = the tool's recommendation to move
-- the line's times (negative = earlier, positive = later; 0 = fine); median_min is NULL when there are no connections. The station page shows ONE train direction at a time: compare with
-- the site per (station_code, train_dir_code), not summed over directions. line_role 'feeder' = a line MOT defines as a feeder line;
-- 'terminal' = a line that starts or ends by the station; main = 1 for the line's main variant.
-- Link: feeder/#st=<station_code>&dir=dk:<train_dir_code>&m=<mode>&day=<day_kind> (suggest_link builds it).

CREATE TABLE site_files (path TEXT, dir TEXT, size_kb INTEGER);
CREATE TABLE kavbug_issues (source TEXT, line TEXT, operator TEXT, rd TEXT, kind TEXT, from_stop TEXT, to_stop TEXT, city TEXT,
  lat REAL, lng REAL, excess_km REAL, trips_day REAL, waste_day_km REAL, ratio REAL, verdict TEXT, reason TEXT, since TEXT, share REAL, rides_checked INTEGER);
-- קו באג (kavbug/) · places where a line's planned route (MOT shape) looks longer than it needs to be. source 'country' = the weekly national
-- scan of the plan (kind: עיקוף = detour vs another line on the same stops, לולאה = loop, ניווט = vs the shortest drivable road, ...);
-- source 'gps' = the plan vs where buses actually drove (share = part of checked rides that drove the planned segment, since = first date).
-- verdict is the tool's own judgement ('אמיתי', 'ספק', 'חשד לקידוד מיותר', 'כנראה עבודות תשתית'...); a 'ספק' row is a candidate, not a proven error.
-- excess_km = extra length of the planned segment; waste_day_km = excess_km × trips_day. The tool checks the planned shape, not stops or timetables.
-- Link: kavbug/#עיקוף/<line>~<operator>~<from_stop>~<to_stop> for one finding, kavbug/#עיר/<city> for a city (suggest_link builds it).

CREATE TABLE skipped_stops (list TEXT, line TEXT, line_dest TEXT, line_type TEXT, operator TEXT, city TEXT, stop_name TEXT, stop_code TEXT,
  dist_m INTEGER, before_m INTEGER, after_m INTEGER, prev_stop TEXT, next_stop TEXT, skipping_lines TEXT, other_lines_count INTEGER, other_lines TEXT);
-- הקו המדלג (skip-stops/) · a line passes right by a stop (dist_m metres from it) that other lines use, without stopping.
-- list 'urban' (main list, urban lines), 'inter' (intercity/regional lines), 'express' (fast lines passing a junction stop: usually
-- intentional, not counted in the main findings). before_m / after_m = distance to the line's previous / next stop (prev_stop / next_stop).
-- skipping_lines = all lines that skip this stop the same way (3 or more = "systematic": the page hides these by default, so the page's
-- default count for a line or city is the rows with fewer than 3 skipping lines); other_lines_count = lines that do stop there
-- (other_lines may be a partial list in 'express'). line_dest is the full route name (origin<->destination-direction#).
-- Link: suggest_link with line and list builds the right filter.

CREATE TABLE rail_reception (from_code TEXT, to_code TEXT, from_name TEXT, to_name TEXT, length_km REAL, trains INTEGER, avg_speed_kmh REAL,
  operator TEXT, good_km REAL, fair_km REAL, weak_km REAL, none_km REAL);
-- קליטה ברכבת (rail/reception/) · estimated cellular reception along each rail segment between two adjacent stations, per operator
-- (operator values: 'פלאפון', 'סלקום', 'פרטנר / הוט (PHI)'). Every 100 m of track is scored as the tool's default view does (double-decker
-- car, which weakens the signal): by distance to the operator's nearest antenna (good < 825 m, fair < 1,925, weak < 3,300, else none),
-- tunnels and covered track = none, a cutting drops one level, a deep trench two, above 120 km/h one. An estimate from antenna locations,
-- not a measurement. from_code/to_code are the two ends of the segment (not a travel direction). trains = trains on the segment in the
-- tool's period (meta). Share of a level = level_km / length_km. Link: rail/reception/.

CREATE TABLE industrial_zones (zone_id TEXT, name TEXT, city TEXT, area_km2 REAL, zone_type TEXT, score INTEGER, score_strong_line INTEGER, score_far_walk INTEGER, score_peak_freq INTEGER, score_near_walk INTEGER, mot_score REAL, peak_departures INTEGER, strong_line TEXT, strong_line_stop TEXT, strong_line_morning_departures INTEGER, far_walk_min REAL, center_walk_min REAL, stops_inside INTEGER, lines_inside INTEGER, lines_near INTEGER, lines_far INTEGER, day_departures_inside INTEGER, day_departures_near INTEGER, lat REAL, lon REAL);
-- נגישות אזורי תעשייה (parks/): how well each industrial / employment zone is served by buses, not wheelchair access. score 0-100 is the site's weighted score:
-- strong line 40% (the most frequent single line in the 06-09 morning peak, strong_line_morning_departures in 3 hours), far walk 30% (walk from the farthest point
-- in the zone to the nearest stop, far_walk_min), peak frequency 20% (peak_departures = useful departures in the 7 peak hours toward/from the zone), near walk 10%
-- (center_walk_min from the zone's center). lines_inside = lines stopping inside the zone, lines_near = stop within 5 min walk, lines_far = 5-14 min walk.
-- mot_score = the Ministry of Transport service score when it exists. Link: parks/#<zone_id>.
-- The lines that serve one zone are in the site file parks/data/<zone_id> (read_site_file, e.g. parks/data/p69.json): lines and linesE hold
-- the same lines (they differ only in how the walk is measured: to the zone's center or to its edge). Each row is line × stop × direction
-- with num, mk (makat), rid (route_id, joins route_reliability), code (stop), t = where the stop is: in (inside the zone), gate, near, far.
-- Count lines with DISTINCT rid. This is per zone: fine for one or a few zones, too many files for all 414 at once.
CREATE TABLE stop_names (stop_code TEXT, name TEXT, city TEXT, street_by_map TEXT, category TEXT, category_he TEXT, suspect INTEGER);
-- התחנה הבאה (next-station/) · stop names checked against the street they stand on (OpenStreetMap). The table holds ONLY the flagged stops;
-- totals per category for all stops (exact, landmark, settlement, mapok, noaddr…) are in meta.note of stop_names, and there is no per-city
-- denominator of all stops here (use the stops table for that). category: mismatch (אי-התאמה מלאה), reversal (היפוך / ציון-דרך), spelling (טעות כתיב), streetvar (אי-התאמה ברחוב), uncertain (ספק / כתיב חלופי),
-- closer (הצעה כללית: a closer cross street; the site may show fewer). suspect = 1 for mismatch/reversal/spelling/streetvar/
-- uncertain: the tool's "סה"כ חשודות" per city = SUM(suspect). Link: next-station/#stop=<stop_code> or next-station/#cat=<category>.
CREATE TABLE stop_checks (stop_code TEXT, name TEXT, city TEXT, check_kind TEXT, detail TEXT, lines TEXT);
-- התחנה הבאה · separate checks (not counted as suspects): check_kind 'nohs' = lines end here without a published destination sign;
-- 'stype' = stop type problem (military base gate, operational or terminal stop used by passengers). detail = the tool's explanation.
-- Link: next-station/#stop=<stop_code>&chk=<check_kind>.

CREATE VIEW active_vehicles AS SELECT * FROM vehicles WHERE active = 1;
-- ready-made: buses active now (vehicles.active, the site's definition). Still one row per plate per operator: count with COUNT(DISTINCT plate).
CREATE VIEW current_bus_lines AS SELECT * FROM lines_catalog WHERE coalesce(last_change, '') <> 'removed' AND mode IS NULL AND historical_only = 0;
-- ready-made: bus line variants that run today (not removed, not archive-only), one row per rd.
"""


_cache = {}


# קובצי נתונים בלבד; תיקיות של כלים שלא עלו לאתר, קוד, בדיקות ומשחק לא נכללים
DATA_FILE = re.compile(r'\.(json|json\.gz|csv|geojson|tsv)$')
SITE_SKIP = {'gis', 'unreleased', 's', '.github', 'docs', 'account', 'game', 'april', 'dark', 'golden', 'magihim-2012', 'reports',
             'sakachot-lab', 'tests', 'tools', 'wiki-check', 'node_modules'}


def get(path):
    if path in _cache:
        return _cache[path]
    req = urllib.request.Request(path if path.startswith('https://') else SITE + path, headers={'User-Agent': 'bochani-db/1.0', 'Cache-Control': 'no-cache'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                _cache[path] = json.load(gzip.GzipFile(fileobj=r) if path.endswith('.gz') else r)
                return _cache[path]
        except Exception:  # noqa: BLE001
            if attempt == 2:
                raise
            time.sleep(20)


def ends(long):
    """'stop-city<->stop-city-1#' → (origin city, destination city)"""
    parts = [p.strip() for p in str(long or '').split('<->')]
    if len(parts) != 2:
        return None, None
    dest = re.sub(r'-[0-9#]{1,3}[א-ת]?$', '', parts[1])
    return parts[0].split('-')[-1].strip() or None, dest.split('-')[-1].strip() or None


TABLES = {'fleet': ['vehicles', 'operators'], 'suspect': ['suspect_data'], 'line_fleet': ['line_fleet', 'line_fleet_models'], 'city_veh': ['city_vehicles'],
          'reliability': ['routes', 'route_reliability', 'operator_reliability', 'city_reliability', 'daily_reliability'],
          'history': ['lines_catalog', 'line_changes', 'line_change_stops'], 'rishui': ['line_rishui'], 'ridership': ['ridership'], 'rail': ['rail_daily', 'rail_line_daily'], 'alerts': ['alerts', 'alert_periods'],
          'reliability_more': ['hourly_reliability', 'region_reliability'], 'rel_daily': ['operator_daily', 'city_daily', 'route_daily'], 'speed': ['city_speed'], 'street_speed': ['street_speed'], 'dep_hourly': ['dep_hourly', 'operator_departure_hour', 'origin_headways'], 'stops': ['stops', 'line_stops'],
          'kavpach': ['kavpach_lines', 'schedule'], 'kavpach_scores': ['kavpach_scores'], 'fares': ['fare_bands'], 'rail_more': ['rail_station_daily', 'rail_hourly'], 'rail_trace': ['rail_segment_gain', 'rail_cut'], 'lightrail': ['lightrail_daily', 'lightrail_line_daily', 'lightrail_station_daily', 'lightrail_segment_gain', 'lightrail_cut', 'lightrail_dark'],
          'line_veh': ['line_vehicles', 'line_departures', 'vehicle_lines'], 'fleet_day': ['fleet_daily', 'fleet_daily_city', 'fleet_daily_plates'],
          'route_more': ['route_extra', 'route_hourly', 'group_extra', 'route_regularity', 'operator_rt_quality'], 'validations': ['validations_operator', 'validations_line'], 'changes': ['upcoming_changes'], 'stop_hist': ['stop_events'],
          'ratzif': ['platform_conflicts'], 'feeder': ['feeder'], 'skip': ['skipped_stops'], 'reception': ['rail_reception'], 'next_station': ['stop_names', 'stop_checks'], 'parks': ['industrial_zones'], 'kavbug': ['kavbug_issues'], 'site_files': ['site_files']}


# Track completed builds separately from SQLite mtime: hourly alert writes also touch the file.
WATCH = {
    'line_fleet': ('line_fleet',), 'line_veh': ('line_vehicles',),
    'reliability': ('route_reliability:30', 'route_reliability:7'),
    'rail': ('rail_daily',), 'lightrail': ('lightrail_daily',),
    'fleet_day': ('fleet_daily',), 'history': ('line_changes',),
}


def coverage(db):
    return {key: str(end or '')[:10] for key, end in db.execute('SELECT dataset, period_to FROM meta')}


def snapshot(path):
    if not os.path.exists(path):
        return 0, {}, []
    with sqlite3.connect(f'file:{path}?mode=ro', uri=True, timeout=5) as db:
        dates = coverage(db)
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='build_status'").fetchone():
            return 0, dates, []  # upgrade: require a first verified build
        stamp, failed = db.execute('SELECT completed, failed FROM build_status').fetchone()
        return stamp, dates, json.loads(failed)


def check_step(db, name, previous):
    if name not in WATCH:
        return
    dates = coverage(db)
    for key in WATCH[name]:
        end = dates.get(key, '')
        if not end or end < previous.get(key, ''):
            raise ValueError(f'{key}: missing or regressed coverage {end} < {previous.get(key)}')
    if name in ('line_fleet', 'line_veh', 'reliability', 'rail', 'lightrail', 'fleet_day'):
        table = {'reliability': 'route_reliability'}.get(name, WATCH[name][0])
        if not db.execute(f'SELECT 1 FROM {table} LIMIT 1').fetchone():
            raise ValueError(f'empty source: {name}')


def record_build(db, failed):
    db.execute('CREATE TABLE build_status (completed REAL, failed TEXT)')
    db.execute('INSERT INTO build_status VALUES (?,?)', (time.time(), json.dumps(failed)))


def build(path):
    _cache.clear()
    # בנייה אחת בכל פעם (הבנייה היומית בשרת והכפתור בדף הניהול): נעילה על קובץ, וקובץ זמני משלה
    lock = open(path + '.lock', 'w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        lock.close()
        raise RuntimeError('another build is running')
    try:
        return _build(path, f'{path}.{os.getpid()}.tmp')
    finally:
        fcntl.flock(lock, fcntl.LOCK_UN); lock.close()


def collect_departures(data, operators, acc, gaps):
    """One pass per service day. Keep only compact paired intervals until the medians are computed."""
    from array import array
    counts = {}
    for rid, flat in data.items():
        rid = str(rid)
        op = operators.get(rid) or None
        prev_m = prev_v = None
        for i in range(0, len(flat) - 1, 2):
            m, v = flat[i], flat[i + 1]
            hour = int(m) // 60
            row = counts.setdefault((hour, op), [0, 0])
            row[0] += 1
            row[1] += v is not None
            if prev_m is not None and 1 <= m - prev_m <= 15:
                key = (rid, hour)
                if key not in gaps:
                    gaps[key] = [0, 0, 0, array('i'), array('f')]
                g = gaps[key]
                g[0] += 1
                if isinstance(v, (int, float)) and isinstance(prev_v, (int, float)):
                    planned = int((m - prev_m) * 60)
                    observed = planned + v - prev_v
                    if observed < 0:
                        g[1] += 1
                    else:
                        g[2] += observed > 2 * planned
                        g[3].append(planned)
                        g[4].append(observed)
            prev_m, prev_v = m, v
            a = acc.setdefault((rid, hour % 24), [0] * 6)
            a[0] += 1
            if v is not None:
                a[1] += 1
                if v != 's':
                    a[2] += 1
                    a[3 if v < -120 else 5 if v > 300 else 4] += 1
    return counts


def headway_rows(gaps):
    from statistics import median
    for (rid, hour), (total, reversed_n, long_n, plan, obs) in gaps.items():
        yield (rid, hour, total, len(obs), reversed_n, median(plan) if plan else None,
               median(obs) if obs else None, long_n)


def _build(path, tmp):
    if os.path.exists(tmp):
        os.remove(tmp)
    db = sqlite3.connect(tmp, uri=True)
    db.executescript(SCHEMA)
    meta = lambda *row: db.execute('INSERT INTO meta VALUES (?,?,?,?,?,?)', row)  # noqa: E731
    done, failed = [], []
    previous = snapshot(path)[1]

    def step(name, fn):
        db.execute('SAVEPOINT step')
        try:
            fn()
            check_step(db, name, previous)
            db.execute('RELEASE step')
            done.append(name)
        except Exception as e:  # noqa: BLE001 — טבלה אחת שנכשלה לא מפילה את השאר
            db.execute('ROLLBACK TO step')
            db.execute('RELEASE step')
            print('failed', name, type(e).__name__, e, flush=True)
            failed.append(name)
            keep_old(name)

    def fleet():
        f = get('fleet/data/fleet.json')
        try:
            of = get('fleet/data/fleet-official.json').get('of') or {}
        except Exception:  # noqa: BLE001 — בלי המאגר הרשמי, העמודות שלו נשארות ריקות
            of = {}
        extra = lambda p, d: (lambda: get(p).get(d) or {})  # noqa: E731
        days, km, bitul, sofi, armor = (opt(extra('fleet/data/fleet-days.json', 'd')), opt(extra('fleet/data/fleet-km.json', 'km')),
                                        opt(lambda: get('fleet/data/fleet-bitul.json')), opt(lambda: get('fleet/data/fleet-bitul-sofi.json')),
                                        opt(extra('fleet/data/fleet-armor.json', 'armor')))
        ARM = {'y': 'ירי', 's': 'אבנים', 'ys': 'ירי ואבנים', 'sy': 'ירי ואבנים'}
        TN = {'צבורי עירוני': 'אוטובוס עירוני', 'צבורי בין-עירוני': 'אוטובוס בין-עירוני', 'צבורי להסע מיוחד': 'אוטובוס הסעות',
              'זעצ הסעות מיוחדות': 'מיניבוס הסעות', 'זעיר צבורי': 'מיניבוס', 'זעיר צבורי סיור': 'מיניבוס תיור',
              'צבורי עיר מפרק': 'אוטובוס מפרקי', 'צבורי בע קומתים': 'אוטובוס דו-קומתי', 'עירוני קומותיים': 'אוטובוס דו-קומתי עירוני',
              'צבורי לסיור': 'אוטובוס תיור', 'פרטי': 'אוטובוס פרטי'}   # כמו fixT בכלי צי הרכבים

        def kab_type(t):
            if not t:
                return False
            c = re.sub(r'^אוטובוס ', '', re.sub(r'\s+', ' ', re.sub('["״]', '', t)).strip())
            n = TN.get(c) or re.sub(r'\s+', ' ', t).strip().replace('להסע מיוחד', 'להסעה מיוחדת')
            return any(w in n for w in ('הסעות', 'מיוחד', 'סיור', 'תיור', 'טיולית', 'פרטי'))
        reg = lambda v: bool(of.get(re.sub(r'\D', '', v[0]).lstrip('0')))  # noqa: E731
        last_all = max((v[2] for o in f['operators'] for v in o['vehicles'] if v[2]), default='')
        try:
            cut = (datetime.date.fromisoformat(last_all) - datetime.timedelta(days=int(f.get('retire_days') or 30))).isoformat()
        except ValueError:
            cut = ''
        rows = []
        for o in f['operators']:
            for v in o['vehicles']:
                p = v[0].lstrip('0')
                x = (of.get(p) or []) + [None] * 7
                k = f"{o['ref']}:{v[0]}"
                dd, kk = (days.get(k) or [None, None]), ((km.get(k) or []) + [None] * 3)
                b = bitul.get(p) or bitul.get(v[0]) or [None, None]
                rows.append((v[0], o['name'], v[1], v[2], v[4], v[5], v[7], x[3] or None,
                             None if not x[3] else int(x[3] == 'חשמל'), x[0], x[1], x[2], x[4], x[5], x[6],
                             v[3], dd[0], dd[1], kk[0], kk[1], kk[2], b[0], b[1] if len(b) > 1 else None,
                             sofi.get(p) or sofi.get(v[0]), ARM.get(armor.get(p) or armor.get(v[0])),
                             (int(reg(v)) if of else None),
                             (int(kab_type(v[7])) if (v[7] or '').strip() else None)))
        upd = str(f.get('updated') or last_all)[:10]
        try:
            act_cut = (datetime.date.fromisoformat(upd) - datetime.timedelta(days=int(f.get('retire_days') or 30))).isoformat()
        except ValueError:
            act_cut = cut
        rows = [r + ((int(bool(r[3]) and r[3] >= act_cut) if act_cut else None),) for r in rows]
        db.executemany(f'INSERT INTO vehicles VALUES ({",".join("?" * 28)})', rows)
        db.executemany('INSERT INTO operators VALUES (?,?)', [(o['name'], str(o['ref'])) for o in f['operators']])
        last = db.execute('SELECT max(last_seen) FROM vehicles').fetchone()[0]
        meta('vehicles', 'צי הרכבים', None, last, f.get('updated'), f'active = last_seen within {f.get("retire_days")} days of updated ({f.get("updated")})')

    def opt(fn):
        try:
            return fn()
        except Exception as e:  # noqa: BLE001 — קובץ צדדי שחסר משאיר עמודות ריקות
            print('optional source failed', type(e).__name__, e, flush=True)
            return {}

    def op_names():
        return {str(o['ref']): o['name'] for o in get('fleet/data/fleet.json')['operators']}

    def real_plate(key):
        p = key.split(':', 1)[-1]
        return p.isdigit() and len(p) >= 5

    def line_veh():
        G, names = get('fleet/data/fleet-line-trips-state.json.gz'), op_names()
        R = G['routes']

        def info(lr):
            r = R.get(lr)
            if not r:
                return None
            od = (r[3] if len(r) > 3 else None) or [None] * 4
            return names.get(str(r[0]), str(r[0])), r[1], r[2], r[4] if len(r) > 4 else None, od[0], od[2] if len(od) > 2 else None
        for mo, lines in G['m'].items():
            rows = []
            for lr, plates in lines.items():
                i = info(lr)
                if i:
                    rows += [(mo, i[0], i[1], i[2], i[3], i[4], i[5], k.split(':', 1)[-1], n) for k, n in plates.items() if real_plate(k)]
            db.executemany('INSERT INTO line_vehicles VALUES (?,?,?,?,?,?,?,?,?)', rows)
        models = G.get('models') or []
        for mo, lines in sorted((G.get('dep') or {}).items())[-2:]:   # שני החודשים האחרונים: הטבלה גדולה
            rows = []
            for lr, deps in lines.items():
                i = info(lr)
                if not i:
                    continue
                for t, v in deps.items():
                    ms = '; '.join(f'{models[v[j]] if v[j] < len(models) else v[j]}: {v[j + 1]}' for j in range(2, len(v) - 1, 2))
                    rows.append((mo, i[0], i[1], i[2], i[3], t, v[0], v[1], ms))
            db.executemany('INSERT INTO line_departures VALUES (?,?,?,?,?,?,?,?,?)', rows)
        days = G.get('days') or [None]
        meta('line_vehicles', 'צי הרכבים · לפי קו', days[0], days[-1], days[-1], 'months: ' + ', '.join(sorted(G['m'])) + '; the last month is partial')
        S = get('fleet/data/fleet-state.json')
        mon = lambda i: f'{2020 + i // 12}-{i % 12 + 1:02d}'  # noqa: E731
        rows = []
        for key, v in S['vehicles'].items():
            ref, plate = key.split(':', 1)
            if not real_plate(key):
                continue
            hist = v[6] if len(v) > 6 and isinstance(v[6], dict) else {}
            for lr, ab in hist.items():
                a, b = ab[0], ab[1]   # מאז 12.2026 יש לפעמים ערך שלישי (מסכת חודשים)
                r = R.get(lr) or [None] * 5
                rows.append((plate, names.get(ref, ref), lr, r[4] if len(r) > 4 else None, r[1], r[2], mon(a), mon(b)))
        db.executemany('INSERT INTO vehicle_lines VALUES (?,?,?,?,?,?,?,?)', rows)
        meta('vehicle_lines', 'צי הרכבים', None, S.get('scanned_to'), S.get('scanned_to'),
             'line history measured for ' + '; '.join(f'{a} to {b}' for a, b in S.get('lm_cov') or []))

    def fleet_day():
        I = get('bus/data/fleetday/index.json')
        for d in I['days']:
            X = get(f'bus/data/fleetday/{d}.json')
            db.execute('INSERT INTO fleet_daily VALUES (?,?,?,?)', (d, X.get('wd'), '*', X.get('n')))
            db.executemany('INSERT INTO fleet_daily VALUES (?,?,?,?)', [(d, X.get('wd'), k, n) for k, n in (X.get('ops') or {}).items()])
            db.executemany('INSERT INTO fleet_daily_city VALUES (?,?,?)', [(d, k, n) for k, n in (X.get('city') or {}).items()])
            db.executemany('INSERT INTO fleet_daily_plates VALUES (?,?,?,?,?)', [
                (d, X.get('wd'), v[0], c, ', '.join((x.get('op') or {}).keys())) for c, x in (X.get('cl') or {}).items() for v in x.get('v') or [] if v])
            _cache.pop(f'bus/data/fleetday/{d}.json', None)
        meta('fleet_daily', 'כל ידע · צי יומי', I['days'][0], I['days'][-1], I['days'][-1], None)

    def route_more():
        for per in ('7', '30'):
            P = get(f'bus/data/periods/{per}.json')
            B = P.get('bunch') or {}
            br = B.get('routes') or {}
            rows, hrs = [], []
            for r in P['routes']:
                r = list(r) + [None] * 13
                s, reach, vt, b = (r[5] or [None] * 3), (r[10] or [None] * 4), (r[9] or [None] * 4), (br.get(r[0]) or [None] * 3)
                rows.append((per, r[0], *(list(s) + [None] * 3)[:3], *(list(reach) + [None] * 4)[:4], *(list(b) + [None] * 3)[:3],
                             vt[0] if isinstance(vt[0], str) else None, *[x if isinstance(x, int) else None for x in (list(vt) + [None] * 4)[1:4]]))
                hrs += [(per, r[0], h, n, on) for h, n, on in (r[7] or [])]
            db.executemany(f'INSERT INTO route_extra VALUES ({",".join("?" * 16)})', rows)
            db.executemany('INSERT INTO route_hourly VALUES (?,?,?,?,?)', hrs)
            for scope, key, idx in (('operator', 'agencies', 5), ('city', 'cities', 3)):
                bb = B.get(key) or {}
                db.executemany('INSERT INTO group_extra VALUES (?,?,?,?,?,?,?)', [
                    (per, scope, g[0], (g[idx] or [None])[0], *((bb.get(g[0]) or []) + [None] * 3)[:3]) for g in P.get(key) or []])
            db.executemany('INSERT INTO group_extra VALUES (?,?,?,?,?,?,?)', [
                (per, 'region', k, None, *((list(v) + [None] * 3)[:3])) for k, v in (B.get('regions') or {}).items()])
            ew = []
            for rid, v in (P.get('ewt') or {}).items():
                if v[0] >= 5 and v[1] and v[3]:
                    sw, aw = v[2] / (2 * v[1]), v[4] / (2 * v[3])
                    ew.append((per, rid, v[0], round(sw, 2), round(aw, 2), round(aw - sw, 2)))
            db.executemany('INSERT INTO route_regularity VALUES (?,?,?,?,?,?)', ew)
            db.executemany('INSERT INTO operator_rt_quality VALUES (?,?,?,?,?)', [
                (per, ag, v[0], round(v[2] / v[0], 4), round(v[1] / v[0], 4)) for ag, v in (P.get('rtq') or {}).items() if v and v[0]])

    def validations():
        try:
            I = get('bus/data/validations/index.json')
        except Exception:  # noqa: BLE001 — עד החישוב הראשון (30.12.2026) אין קובץ
            return
        for m in [r['month'] for r in I.get('months') or []]:
            X = get(f'bus/data/validations/{m}.json')
            db.executemany('INSERT INTO validations_operator VALUES (?,?,?,?,?,?,?)', [(m, ag, *v[:5]) for ag, v in (X.get('ops') or {}).items()])
            db.executemany('INSERT INTO validations_line VALUES (?,?,?,?,?,?,?,?,?,?)', [(m, *l[:9]) for l in X.get('lines') or []])
        ms = [r['month'] for r in I.get('months') or []]
        if ms:
            meta('validations_operator', 'תיקופי רב-קו מול נסיעות שלא נצפו (data.gov.il)', ms[0], ms[-1], None, None)

    def changes():
        C = get('line-changes/data/index.json')
        rows = []
        for x in C['changes']:
            if x.get('comb'):
                continue   # השוואה משולבת של כמה שינויים שכבר ברשימה — לא שינוי נוסף
            od, t = (x.get('od') or [None, None]) + [None], x.get('tot') or {}
            rows.append((x.get('id'), x.get('eff'), x.get('line'), x.get('makat'), x.get('op'), od[0], od[1], ', '.join(x.get('chcities') or []),
                         x.get('kind'), x.get('summary'), t.get('add'), t.get('rem'), x.get('last') or ((x.get('hds') or [None])[-1])))
        db.executemany(f'INSERT INTO upcoming_changes VALUES ({",".join("?" * 13)})', rows)
        meta('upcoming_changes', 'מצגת לשינוי בקו', C.get('ref'), None, C.get('gen'), f"changes effective from {C.get('ref')} up to {C.get('horizon')} days after {C.get('feed')}")

    def stop_hist():
        H = get('line-history/data/stops-hist.json')
        rows = []
        for code, evs in H.items():
            for e in evs:
                k = e.get('k')
                old, new = ((e.get('on'), e.get('nn')) if k == 'renamed' else (e.get('oc'), e.get('nc')) if k == 'city'
                            else (e.get('op') or None, e.get('np')) if k == 'platform' else (e.get('oh'), e.get('nh')) if k == 'pubdest' else (None, None))
                rows.append((code, e.get('d'), k, e.get('n') or e.get('nn'), e.get('t'), old, new, e.get('dist'), ','.join(e.get('lines') or [])))
        db.executemany('INSERT INTO stop_events VALUES (?,?,?,?,?,?,?,?,?)', rows)
        meta('stop_events', 'הקו בזמן · תחנות', min(r[1] for r in rows), max(r[1] for r in rows), None, None)

    def suspect():
        X = get('fleet/data/fleet-suspect.json')
        for c in X.get('checks') or []:
            rows = list(c.get('rows') or []) + [r for g in c.get('groups') or [] for r in g.get('rows') or []]
            db.executemany('INSERT INTO suspect_data VALUES (?,?,?,?,?,?,?)', [(
                c.get('id'), c.get('title'), c.get('note'), r.get('plate'), r.get('op'), r.get('model'),
                json.dumps({k: v for k, v in r.items() if k not in ('plate', 'op', 'model')}, ensure_ascii=False)) for r in rows])
        meta('suspect_data', 'צי הרכבים · נתונים חשודים', None, None, X.get('updated'), None)

    def lines_fleet():
        L, f = get('fleet/data/fleet-lines.json'), get('fleet/data/fleet.json')
        names = {o['ref']: o['name'] for o in f['operators']}
        for l in L['lines']:
            op = names.get(l[0], str(l[0]))
            db.execute('INSERT INTO line_fleet VALUES (?,?,?,?,?,?,?,?,?)', (op, l[1], l[2], l[3], l[4], l[6][0], l[6][1], l[7][0], l[7][1]))
            db.executemany('INSERT INTO line_fleet_models VALUES (?,?,?,?,?,?)', [(op, l[1], l[2], L['models'][m] or None, v, t) for m, v, t in l[5]])
        meta('line_fleet', 'צי הרכבים · לפי קו', L['from'], L['to'], L['updated'], f'new = model year >= {L.get("newy")}')

    def city_veh():
        C, f = get('fleet/data/fleet-city-veh.json'), get('fleet/data/fleet.json')
        names = {str(o['ref']): o['name'] for o in f['operators']}
        cov = C.get('cov') or []

        def months(mask):
            try:
                m = int(mask, 16) if mask else 0
            except ValueError:
                return []
            return [f'{2020 + i // 12}-{i % 12 + 1:02d}' for i in range(m.bit_length()) if m >> i & 1]

        rows = []
        for key, e in C['v'].items():
            ref, plate = key.split(':', 1)
            for j, ci in enumerate(e[1]):
                mask = e[0]
                cm = e[2][j] if len(e) > 2 and j < len(e[2]) else ''
                if cm != '' and cov:   # מסיכה לעיר: בחודשים שב-cov היא גוברת על הכללית (כמו cityMask באתר)
                    m = int(e[0], 16) if e[0] else 0
                    p = int(cm, 16)
                    for k, mi in enumerate(cov):
                        m = m | (1 << mi) if p >> k & 1 else m & ~(1 << mi)
                    mask = format(m, 'x') if m else ''
                ms = months(mask)
                rows.append((plate, names.get(ref, ref), C['cities'][ci], ','.join(ms), ms[-1] if ms else None))
        db.executemany('INSERT INTO city_vehicles VALUES (?,?,?,?,?)', rows)
        exact = ','.join(f'{2020 + i // 12}-{i % 12 + 1:02d}' for i in cov)
        meta('city_vehicles', 'צי הרכבים · עיר', None, None, C.get('updated'),
             f'months measured per city: {exact}. Other months mean the vehicle ran somewhere that month, not necessarily in this city')

    def reliability():
        R = get('bus/data/routes.json')
        for rid, m in R.items():
            m = (list(m) + [''] * 11)[:11]
            a, b = ends(m[2])
            db.execute('INSERT INTO routes VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', (rid, *m[:7], m[8], m[9], m[10], a, b))
        idx = get('bus/data/periods/index.json')
        for per in ('7', '30'):
            P = get(f'bus/data/periods/{per}.json')
            db.executemany('INSERT INTO route_reliability VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                           [(per, r[0], r[1], r[2], r[3], *r[4], *r[6]) for r in P['routes']])
            db.executemany('INSERT INTO operator_reliability VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                           [(per, a[0], a[1], a[2], a[3], *a[4], *a[6]) for a in P['agencies']])
            db.executemany('INSERT INTO city_reliability VALUES (?,?,?,?,?,?,?,?,?,?)', [(per, c[0], c[4], c[5], c[1], *c[2]) for c in P['cities']])
            days = idx['periods'][per]
            meta(f'route_reliability:{per}', 'כל ידע', days[0], days[-1], idx.get('updated'), f'period {per} days')
        I = get('bus/data/index.json')
        db.executemany('INSERT INTO daily_reliability VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                       [(d['d'], d['sched'], d['obs'], d['meas'], *d['c'], *(d.get('o') or [None] * 5)) for d in I['days']])
        meta('daily_reliability', 'כל ידע', I['days'][0]['d'], I['days'][-1]['d'], idx.get('updated'), None)

    def history():
        L = get('line-history/data/lines.json')
        WA = {'1': 'accessible', '2': 'not accessible'}
        db.executemany('INSERT OR REPLACE INTO lines_catalog VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                       [(x['rd'], x['rd'].split('-')[0], x.get('line'), x.get('dest'), x.get('op'), x.get('tt'), x.get('lk'), x.get('ld'),
                         ','.join(x.get('ks') or []), 1 if x.get('historicalOnly') else 0, WA.get(str(x.get('wa') or ''))) for x in L['lines']])
        meta('lines_catalog', 'הקו בזמן', None, None, L.get('gen'), None)
        D = get('line-history/data/digest.json')
        kinds = {'new': 'וריאנט חדש', 'route': 'שינוי מסלול', 'redraw': 'תיקון שרטוט', 'terminal': 'שינוי קצה המסלול', 'extend': 'הארכת קו',
                 'shorten': 'קיצור קו', 'stops-add': 'תחנות נוספו', 'stops-del': 'תחנות ירדו', 'stops': 'שינוי תחנות', 'removed': 'הקו ירד',
                 'planned-dropped': 'תוכנן ולא נכנס לפעול', 'operator': 'החלפת מפעיל', 'dest': 'שינוי יעד', 'renum': 'שינוי מספר'}
        seen = set()
        for x in D['items']:
            k = (x['d'], x['rd'], x['k'])
            if k in seen:
                continue
            seen.add(k)
            db.execute('INSERT INTO line_changes VALUES (?,?,?,?,?,?)', (x['d'], x['rd'], x.get('mk'), x.get('line'), kinds.get(x['k'], x['k']), ' ↔ '.join(x.get('ct') or [])))
        meta('line_changes', 'הקו בזמן', None, D['gen'], D['gen'], f'last {D["days"]} days')
        since = min((x['d'] for x in D['items']), default='9999')

        def diff(rd):
            req = urllib.request.Request(SITE + 'line-history/data/lines/' + urllib.parse.quote(rd.replace('#', 'H')) + '.json', headers={'User-Agent': 'bochani-db/1.0'})
            for attempt in range(3):
                try:
                    with urllib.request.urlopen(req, timeout=60) as r:
                        h = json.load(r)
                    break
                except Exception:  # noqa: BLE001
                    if attempt == 2:
                        return None
                    time.sleep(5)
            pool, cur, out = h.get('pool') or [], None, []
            for v in h.get('versions') or []:
                raw = v.get('stops')
                if not raw:
                    continue
                try:
                    st = [pool[i] for i in (json.loads(raw) if isinstance(raw, str) else raw)]
                except (ValueError, TypeError, IndexError):
                    continue
                if cur is not None and st != cur and (v.get('d') or '') >= since:
                    # לפי ספירה, לא לפי קבוצה: תחנה שמופיעה פעם נוספת במסלול נחשבת כתחנה שנוספה
                    old, new = Counter(x[0] for x in cur), Counter(x[0] for x in st)
                    seen_n, seen_o = Counter(), Counter()
                    for i, x in enumerate(st):
                        seen_n[x[0]] += 1
                        if seen_n[x[0]] > old[x[0]]:
                            out.append((v['d'], rd, rd.split('-')[0], h.get('line'), 'נוספה', x[0], x[1], i + 1))
                    for i, x in enumerate(cur):
                        seen_o[x[0]] += 1
                        if seen_o[x[0]] > new[x[0]]:
                            out.append((v['d'], rd, rd.split('-')[0], h.get('line'), 'ירדה', x[0], x[1], i + 1))
                cur = st
            return out

        from collections import Counter
        from concurrent.futures import ThreadPoolExecutor
        rds = sorted({x['rd'] for x in D['items']})[:1500]
        failed = 0
        with ThreadPoolExecutor(8) as ex:
            for rows in ex.map(diff, rds):
                if rows is None:
                    failed += 1
                    continue
                db.executemany('INSERT INTO line_change_stops VALUES (?,?,?,?,?,?,?,?)', rows)
        if failed > max(5, len(rds) // 20):   # האתר לא זמין: נשארים עם הטבלאות של אתמול ולא עם טבלה חסרה
            raise RuntimeError(f'line_change_stops: {failed} of {len(rds)} line files could not be read')
        meta('line_change_stops', 'הקו בזמן', None, D['gen'], D['gen'],
             f'{len(rds)} line variants changed in the last {D["days"]} days' + (f'; {failed} line files could not be read, their stops are missing' if failed else ''))

    def rel_daily():
        idx = get('bus/data/periods/index.json')
        days = (idx.get('periods') or {}).get('30') or []
        ops, cities, rts, got, miss = [], [], [], [], 0
        for d in days:
            try:   # ניסיון אחד לכל יום (בלי ההמתנות של get), ועוצרים אחרי 3 ימים חסרים ברצף
                req = urllib.request.Request(f'{SITE}bus/data/days/{d}.json.gz', headers={'User-Agent': 'bochani-db/1.0'})
                with urllib.request.urlopen(req, timeout=60) as r:
                    D = json.load(gzip.GzipFile(fileobj=r))
                ops += [(d, a[0], a[1], a[2], a[3], *(list(a[4] or []) + [None] * 5)[:5], *(list(a[6] or []) + [None] * 5)[:5]) for a in D.get('agencies') or []]
                cities += [(d, c[0], c[4] if len(c) > 4 else None, c[5] if len(c) > 5 else None, c[1], *(list(c[2] or []) + [None] * 5)[:5])
                           for c in D.get('cities') or [] if len(c) > 2]
                rts += [(d, r[0], r[1], r[2], r[3], *(list(r[4] or []) + [None] * 5)[:5], *(list(r[6] or []) + [None] * 5)[:5],
                         *(list(r[5] or []) + [None] * 3)[:3]) for r in D.get('routes') or [] if len(r) > 6]
                got.append(d)
                miss = 0
            except Exception:  # noqa: BLE001
                print('rel_daily: no day file', d, flush=True)
                miss += 1
                if miss >= 3:
                    break
        if len(got) < max(1, len(days) - 5):
            raise RuntimeError(f'rel_daily: only {len(got)} of {len(days)} day files')   # נשארים עם הטבלאות של אתמול
        db.executemany(f'INSERT INTO operator_daily VALUES ({",".join("?" * 15)})', ops)
        db.executemany(f'INSERT INTO city_daily VALUES ({",".join("?" * 10)})', cities)
        db.executemany(f'INSERT INTO route_daily VALUES ({",".join("?" * 18)})', rts)
        for t in ('operator_daily', 'city_daily', 'route_daily'):
            meta(t, 'כל ידע', got[0], got[-1], idx.get('updated'), f'{len(got)} of {len(days)} days')

    def reliability_more():
        for per in ('7', '30'):
            P = get(f'bus/data/periods/{per}.json')
            db.executemany('INSERT INTO hourly_reliability VALUES (?,?,?,?)', [(per, h, n, on) for h, n, on in P.get('hours') or []])
            db.executemany('INSERT INTO region_reliability VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [
                (per, r[0], r[4], r[8], r[6], r[7], r[1], *r[2], *(r[5] or [None] * 5)) for r in P.get('regions') or []])

    def speed():
        C, M = get('bus-speed/data/cities.json'), get('bus-speed/data/meta.json')
        rows = []
        for c in C:
            wd, fr = c[5] or [None] * 24, (c[6] if len(c) > 6 and c[6] else [None] * 24)
            rows += [(c[0], c[1], c[2], h, wd[h], fr[h]) for h in range(24)]
        db.executemany('INSERT INTO city_speed VALUES (?,?,?,?,?,?)', rows)
        wdays = (M.get('days') or {}).get('wd') or ['']
        meta('city_speed', 'איפה האוטובוס נתקע', wdays[0], wdays[-1], M.get('built'), None)

    def dep_hourly():
        idx = get('bus/data/periods/index.json')
        days = (idx.get('periods') or {}).get('30') or []
        acc, got, gaps = {}, [], {}
        operators = dict(db.execute('SELECT route_id, operator FROM routes'))
        for d in days:
            try:
                req = urllib.request.Request(f'{SITE}bus/data/days/{d}.dep.json.gz', headers={'User-Agent': 'bochani-db/1.0'})
                with urllib.request.urlopen(req, timeout=60) as r:
                    D = json.load(gzip.GzipFile(fileobj=r))
            except Exception:  # noqa: BLE001 — הדוח נשמר רק מ-24.11.2026
                continue
            got.append(d)
            counts = collect_departures(D, operators, acc, gaps)
            db.executemany('INSERT INTO operator_departure_hour VALUES (?,?,?,?,?,?)',
                           ((d, h, op, n, seen, n - seen) for (h, op), (n, seen) in counts.items()))
        if len(got) < max(1, len(days) - 5):
            raise RuntimeError(f'dep_hourly: only {len(got)} of {len(days)} departure files')   # נשארים עם הטבלה של אתמול
        db.executemany('INSERT INTO dep_hourly VALUES (?,?,?,?,?,?,?,?)', [(k[0], k[1], *v) for k, v in acc.items()])
        db.executemany('INSERT INTO origin_headways VALUES (?,?,?,?,?,?,?,?)', headway_rows(gaps))
        missing = sorted(set(days) - set(got))
        note = f'{len(got)} of {len(days)} days' + (', missing ' + ', '.join(missing) if missing else '')
        for table in TABLES['dep_hourly']:
            meta(table, 'כל ידע (דוח יציאות)', min(got), max(got), idx.get('updated'), note)

    def street_speed():
        C = get('bus-speed/data/cities.json')
        by_tile = {}
        for ci, c in enumerate(C):
            try:
                X = get('bus-speed/data/xl/%d.json' % ci)
            except Exception:  # noqa: BLE001 — יישוב בלי קובץ רחובות
                continue
            _cache.pop('bus-speed/data/xl/%d.json' % ci, None)
            for k, lst in (X.get('t') or {}).items():
                by_tile.setdefault(k, []).extend((c[0], i, X['n'][j] if 0 <= j < len(X['n']) else '') for i, j in lst)
        acc, miss = {}, 0
        for k, lst in by_tile.items():
            try:
                recs = get('bus-speed/data/t/%s.json' % k)
            except Exception:  # noqa: BLE001
                miss += 1
                continue
            _cache.pop('bus-speed/data/t/%s.json' % k, None)   # 700 אריחים: לא לשמור בזיכרון
            for city, i, street in lst:
                if not street or i >= len(recs):
                    continue
                r = recs[i]
                wd = [float(v) if v else None for v in (str(r[4] or '').split(',') + [''] * 24)[:24]]
                fr = [float(v) if v else None for v in (str(r[5] or '').split(',') + [''] * 24)[:24]]
                if sum(v is not None for v in wd) < 6:
                    continue
                w = max(1, int(r[3] or 1))
                a = acc.setdefault((city, street), {'n': 0, 's': 0, 'lat': 0.0, 'lon': 0.0, 'wd': [[0, 0] for _ in range(24)], 'fr': [[0, 0] for _ in range(24)]})
                a['n'] += 1; a['s'] += w; a['lat'] += r[0] * w; a['lon'] += r[1] * w
                for h in range(24):
                    for key, arr in (('wd', wd), ('fr', fr)):
                        if arr[h] is not None:
                            a[key][h][0] += arr[h] * w; a[key][h][1] += w
        rows = []
        for (city, street), a in acc.items():
            hw = [round(x / n, 1) if n else None for x, n in a['wd']]
            hf = [round(x / n, 1) if n else None for x, n in a['fr']]
            day = lambda hs: (lambda v: round(sum(v) / len(v), 1) if v else None)([x for x in hs[6:22] if x is not None])  # noqa: E731
            dayw = [(h, x) for h, x in enumerate(hw) if x is not None and 6 <= h <= 21]
            sh = min(dayw, key=lambda t: t[1]) if dayw else (None, None)
            rows.append((city, street, a['n'], a['s'], round(a['lat'] / a['s'], 5), round(a['lon'] / a['s'], 5), day(hw), day(hf), sh[0], sh[1],
                         ','.join('' if x is None else str(x) for x in hw), ','.join('' if x is None else str(x) for x in hf)))
        if miss > max(5, len(by_tile) // 20):
            raise RuntimeError(f'street_speed: {miss} of {len(by_tile)} tiles could not be read')   # נשארים עם הטבלה של אתמול
        db.executemany('INSERT INTO street_speed VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', rows)
        M = get('bus-speed/data/meta.json')
        wdays = (M.get('days') or {}).get('wd') or ['']
        meta('street_speed', 'איפה האוטובוס נתקע (לפי רחוב)', wdays[0], wdays[-1], M.get('built'), None)

    def stops():
        X = get('fares/data/stops.json')
        db.executemany('INSERT OR REPLACE INTO stops VALUES (?,?,?,?,?)', [(k, v[0], v[1], v[2], v[3]) for k, v in X['stops'].items()])
        L = get('data-stops.json')
        db.executemany('INSERT INTO line_stops VALUES (?,?,?,?)', [(r[0], r[1], r[2], r[3]) for r in L])
        # תחנות הרכבת (קודים 17xxx) מהלוח המדויק שכבר בשרת, כדי שבוחני ימצא את הקוד ויקרא ל-stop_trips (שלמה 29.12)
        tt_dir = os.path.join(os.path.dirname(path), 'tt')
        tts = sorted(f for f in os.listdir(tt_dir) if re.fullmatch(r'tt-\d{4}-\d{2}-\d{2}\.sqlite', f)) if os.path.isdir(tt_dir) else []
        if tts:
            try:
                with sqlite3.connect(f'file:{os.path.join(tt_dir, tts[-1])}?mode=ro', uri=True) as t:
                    rail = t.execute('SELECT s.stop_code, s.name, s.lat, s.lon FROM tt_stops s WHERE s.stop_code IN (SELECT ps.stop_code FROM tt_pat_stops ps '
                                     'JOIN tt_trips tr ON tr.pat = ps.pat JOIN tt_routes r ON r.route_id = tr.route_id WHERE r.route_type = 2)').fetchall()
                db.executemany('INSERT OR IGNORE INTO stops VALUES (?,?,?,?,?)', [(str(c), 'תחנת רכבת ' + n, n, la, lo) for c, n, la, lo in rail])
            except sqlite3.Error as e:
                print('rail stations from timetable failed', e, flush=True)
        meta('stops', 'תחנות (מחירון, קו פח)', None, None, X.get('gen'), None)

    def kavpach():
        M = get('data-main.json')
        db.executemany('INSERT INTO kavpach_lines VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', [
            (r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[12], r[13]) for r in M])
        T = get('data-schedule.json')
        db.executemany('INSERT INTO schedule VALUES (?,?,?,?,?,?,?)', [
            (r[0], r[1], r[2], ''.join(sorted(set(re.findall(r'[1-7]', str(r[4] or ''))))), r[5], r[6], r[7]) for r in T])
        meta('schedule', 'קו פח (לוח זמנים ונוסעים לנסיעה, משרד התחבורה)', None, None, None, None)

    def kavpach_scores():
        D = get('data-lines.json'); th = (D.get('psetDefaults') or {}).get('minScore', 25)
        rows = []
        for l in D['lines']:
            sc = l.get('sc') or {}; lv = sc.get('live') or {}
            for mk in (l.get('makats') or ([l['makat']] if l.get('makat') else [])):
                rows.append((l.get('groupKey'), str(mk), l.get('lineNum'), l.get('category'), l.get('origin'), l.get('dest'), l.get('district'),
                             sc.get('score'), sc.get('rawScore'), int((sc.get('score') or 0) >= th), int(bool(lv.get('rm'))), lv.get('rmd'),
                             int(bool(sc.get('uncounted'))), l.get('avgRiders'), l.get('avgPeak'), l.get('totalTrips'), l.get('totalKm'), l.get('wastedKm'),
                             sc.get('dhWeekly'), l.get('avgCost'), l.get('costBenchmark'), l.get('costRatio')))
        db.executemany('INSERT INTO kavpach_scores VALUES (' + ','.join('?' * 22) + ')', rows)
        meta('kavpach_scores', 'קו פח (ציון יעילות ועלות לנוסע)', None, None, D.get('updated'), None)
        db.executemany('INSERT INTO golden_scores VALUES (' + ','.join('?' * 21) + ')', golden_rows(D['lines']))
        meta('golden_scores', 'הקו המוזהב (ניקוד לפי ברירת המחדל של האתר)', None, None, D.get('updated'), None)

    def golden_rows(lines):
        """הניקוד של הקו המוזהב, כמו ב-kavpach/src/07-golden.jsx עם GOLD_DEFAULTS (שלמה 21.12): שערי כניסה, ושישה רכיבים"""
        mx = {'trips': 20, 'km': 15, 'cost': 20, 'riders': 15, 'peak': 10, 'volume': 20}
        c01 = lambda x: max(0.0, min(1.0, x))
        ramp = lambda v, z, f: c01((v - z) / (f - z)) if f > z else float(v >= f)
        out = []
        for l in lines:
            if ((l.get('sc') or {}).get('live') or {}).get('rm'):
                continue
            n, k = l.get('totalTrips') or 0, l.get('scale') or 1
            ar, pk = l.get('avgRiders') or 0, l.get('avgPeak') or 0
            if n < 30 or ar < 25 * k or pk < 25 * k:
                continue
            tk, cr = l.get('totalKm') or 0, l.get('costRatio') or 0
            f = {'trips': c01((95 - (l.get('percentLow') or 0)) / 90), 'km': c01(1 - ((l.get('wastedKm') or 0) / tk if tk > 0 else 0)),
                 'cost': 0.5 if cr == 0 else ramp(1 - cr, 0, 0.5), 'riders': ramp(ar, 25 * k, 100 * k), 'peak': ramp(pk, 25 * k, 55 * k),
                 'volume': ramp(math.log10(max(ar * n, 1)), math.log10(2000), math.log10(60000))}
            p = {x: round(f[x] * mx[x], 1) for x in mx}
            score = min(100, round(sum(f[x] * mx[x] for x in mx) * 100 / sum(mx.values())))
            for mk in (l.get('makats') or ([l['makat']] if l.get('makat') else [])):
                out.append((l.get('groupKey'), str(mk), l.get('lineNum'), l.get('category'), l.get('origin'), l.get('dest'), l.get('district'),
                            score, int(score >= 60), int(l.get('category') == 'תלמידים'), p['trips'], p['km'], p['cost'], p['riders'], p['peak'],
                            p['volume'], n, round(ar, 1), round(pk, 1), round(ar * n), round(cr, 2) if cr else None))
        return out

    def fares():
        html = urllib.request.urlopen(urllib.request.Request(SITE + 'fares/', headers={'User-Agent': 'bochani-db/1.0'}), timeout=60).read().decode()
        block = re.search(r'const ZONES=\[(.*?)\];', html, re.S).group(1)
        rows, lo = [], 0.0
        for m in re.finditer(r"\{n:'([^']+)'.*?max:([\w.]+),\s*bus:([\d.]+),\s*train:([\w.]+),\s*daily:([\d.]+),\s*dt:([\w.]+),\s*mb:([\d.]+),\s*mt:([\d.]+)\}", block):
            num = lambda x: None if x in ('null', 'Infinity') else float(x)  # noqa: E731
            hi = num(m.group(2))
            rows.append((m.group(1), lo, hi, float(m.group(3)), num(m.group(4)), float(m.group(5)), num(m.group(6)), float(m.group(7)), float(m.group(8))))
            lo = hi or lo
        assert len(rows) >= 5
        db.executemany('INSERT INTO fare_bands VALUES (?,?,?,?,?,?,?,?,?)', rows)
        peri = re.search(r'const PERI=\{m:([\d.]+)', html)
        meta('fare_bands', 'מחירון הנסיעות (משרד התחבורה)', None, None, None,
             'Eilat ~15% cheaper (no VAT); monthly pass outside the Tel Aviv/Jerusalem/Haifa metro areas up to 40 km capped at '
             + (peri.group(1) if peri else '?') + ' ₪; some lines have a flat fare')

    def rail_trace():
        from concurrent.futures import ThreadPoolExecutor
        N = get('rail/data/stations.json')
        nm = lambda c: (N.get(str(c)) or [None])[0]
        days = (get('rail/data/trace/index.json').get('days') or [])[-60:]
        def one(d):
            try:
                return get(f'rail/data/trace/sum/{d}.json')
            except Exception as e:  # noqa: BLE001
                print('rail trace: no', d, e, flush=True)
                return None
        with ThreadPoolExecutor(8) as ex:
            sums = [x for x in ex.map(one, days) if x]
        if len(sums) < max(1, len(days) // 2):
            raise RuntimeError(f'rail trace: only {len(sums)} of {len(days)} days')
        for S in sums:
            d = S.get('d')
            rows = []
            for line, segs in [(None, S.get('seg') or {})] + list((S.get('lines') or {}).items()):
                for k, v in segs.items():
                    a, b = k.split('>')
                    n = v[0] or 0
                    rows.append((d, line, a, nm(a), b, nm(b), n, round(v[1] / n, 2) if n else None, v[2], round(v[3] / n, 3) if n else None, v[4], v[1]))
            db.executemany('INSERT INTO rail_segment_gain VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', rows)
            db.executemany('INSERT INTO rail_cut VALUES (?,?,?,?,?,?,?)',
                           [(d, c.get('tn'), c.get('nm'), str(c.get('at')), nm(c.get('at')), c.get('m'), c.get('k')) for c in S.get('cut') or []])
        meta('rail_segment_gain', 'רכבת · איפה נצבר איחור', sums[0].get('d'), sums[-1].get('d'), sums[-1].get('d'), None)

    def rail_more():
        I, N = get('rail/data/index.json'), get('rail/data/stations.json')
        for d in I['days']:
            db.executemany('INSERT INTO rail_station_daily VALUES (?,?,?,?,?,?,?,?,?)', [
                (d['d'], k, (N.get(k) or [None])[0], v.get('rides'), v.get('n'), v.get('on'), v.get('avg'), v.get('med'), v.get('p90'))
                for k, v in (d.get('stations') or {}).items()])
            db.executemany('INSERT INTO rail_hourly VALUES (?,?,?,?,?,?)', [
                (d['d'], int(h), v.get('rides'), v.get('n'), v.get('on'), v.get('avg')) for h, v in (d.get('hours') or {}).items()])

    def lightrail():
        from concurrent.futures import ThreadPoolExecutor
        B = 'light-rail/data/'
        I, N = get(B + 'index.json'), get(B + 'stations.json')
        nm = lambda c: (N.get(str(c)) or [None])[0]
        city_of = lambda c: (N.get(str(c)) or [None] * 5)[4]
        es = lambda v: round(v['e'] / v['n'], 3) if v.get('n') and v.get('e') is not None else None
        row = lambda v: (v.get('rides'), v.get('n'), v.get('on'), es(v), v.get('avg'), v.get('med'), v.get('p90'))
        FROM = {'ירושלים': '2026-12-23'}   # כפיר משדר באופן אמין רק מ-23.12 (כמו בדף): לפני כן לא נחשב
        on = lambda c, day: not (c in FROM and day < FROM[c])
        for d in I['days']:
            cs = {c: v for c, v in (d.get('cities') or {}).items() if on(c, d['d'])}
            tot = d if len(cs) == len(d.get('cities') or {}) else (next(iter(cs.values())) if len(cs) == 1 else None)
            if tot:
                db.execute('INSERT INTO lightrail_daily VALUES (?,?,?,?,?,?,?,?,?)', (d['d'], 'הכל') + row(tot))
            db.executemany('INSERT INTO lightrail_daily VALUES (?,?,?,?,?,?,?,?,?)', [(d['d'], c) + row(v) for c, v in cs.items()])
            db.executemany('INSERT INTO lightrail_line_daily VALUES (?,?,?,?,?,?,?,?,?,?)', [(d['d'], ln.split(' · ')[0], ln) + row(v) for ln, v in (d.get('lines') or {}).items() if on(ln.split(' · ')[0], d['d'])])
            db.executemany('INSERT INTO lightrail_station_daily VALUES (?,?,?,?,?,?,?,?,?)', [
                (d['d'], city_of(k), k, nm(k), v.get('rides'), v.get('n'), v.get('on'), es(v), v.get('avg')) for k, v in (d.get('stations') or {}).items() if on(city_of(k), d['d'])])
            db.executemany('INSERT INTO lightrail_dark VALUES (?,?,?,?)', [(d['d'], x.get('c'), x.get('ln'), x.get('rides')) for x in d.get('dark') or [] if not x.get('part') and on(x.get('c'), d['d'])])
        days = (get(B + 'trace/index.json').get('days') or [])[-60:]
        def one(d):
            try:
                return get(f'{B}trace/sum/{d}.json')
            except Exception as e:  # noqa: BLE001
                print('lightrail trace: no', d, e, flush=True)
                return None
        with ThreadPoolExecutor(8) as ex:
            sums = [x for x in ex.map(one, days) if x]
        for S in sums:
            d, rows = S.get('d'), []
            for line, segs in [(None, S.get('seg') or {})] + list((S.get('lines') or {}).items()):
                if line and not on(line.split(' · ')[0], d):
                    continue
                for k, v in segs.items():
                    a, b = k.split('>')
                    if not line and not (on(city_of(a), d) and on(city_of(b), d)):
                        continue
                    n = v[0] or 0
                    lost = v[2] if len(v) > 2 and v[2] is not None else None
                    rows.append((d, line, nm(a), nm(b), n, round(v[1] / n, 2) if n else None, round(v[3] / n, 3) if n else None,
                                 round(lost, 1) if lost is not None else None, round(lost - v[1], 1) if lost is not None else None))
            db.executemany('INSERT INTO lightrail_segment_gain VALUES (?,?,?,?,?,?,?,?,?)', rows)
            db.executemany('INSERT INTO lightrail_cut VALUES (?,?,?,?,?,?)', [(d, c.get('tn'), c.get('nm'), nm(c.get('at')), c.get('m'), c.get('k')) for c in S.get('cut') or [] if on((c.get('nm') or '').split(' · ')[0], d)])
        meta('lightrail_daily', 'מדד אמינות הרכבת הקלה', I['days'][0]['d'], I['days'][-1]['d'], I.get('updated'), None)

    def riders():
        K = get('kavpach-ridership.json')
        for mk, x in K['m'].items():
            for q, w in zip(K['q'], x.get('w') or []):
                db.execute('INSERT INTO ridership VALUES (?,?,?,?)', (mk, q, w, x.get('rec')))
        meta('ridership', 'נתוני נוסעים של משרד התחבורה', K['q'][0], K['q'][-1], K.get('gen'), 'quarters: ' + ', '.join(K['q']))

    def rail():
        I = get('rail/data/index.json')
        for d in I['days']:
            db.execute('INSERT INTO rail_daily VALUES (?,?,?,?,?,?,?)', (d['d'], d.get('rides'), d.get('meas'), d.get('on'), d.get('avg'), d.get('med'), d.get('p90')))
            db.executemany('INSERT INTO rail_line_daily VALUES (?,?,?,?,?,?,?,?)',
                           [(d['d'], ln, v.get('rides'), v.get('n'), v.get('on'), v.get('avg'), v.get('med'), v.get('p90')) for ln, v in (d.get('lines') or {}).items()])
        meta('rail_daily', 'מדד אמינות הרכבת', I['days'][0]['d'], I['days'][-1]['d'], None, None)

    def alerts():
        A = get('alerts/data/alerts.json')
        causes = A.get('causes') or {}
        fill_alerts(db, A)
        meta('alerts', 'הקו המודיע', None, None, A.get('gen'), None)

    def ratzif():
        d = get('ratzif/data/conflicts.json')
        ops, st, rows = d.get('ops') or [], d['st'], []
        for r in d.get('c') or []:
            s = st[r[0]]
            if 'תפעולי' in (s[1] or ''):
                continue
            ls = r[3]
            lines = ', '.join(f"{l[0]} → {l[1]}" + (f" ({l[3]})" if len(l) > 3 and (l[3] or 1) > 1 else '') for l in ls)
            opn = ', '.join(sorted({ops[l[2]] for l in ls if isinstance(l[2], int) and l[2] < len(ops)}))
            plat = s[3] if len(s) > 3 and s[3] and 'קומה' not in s[3] else ''
            rows.append((s[0], s[1], s[2], plat, r[1], r[2], r[4] if len(r) > 4 and r[4] else len(ls), lines, opn))
        db.executemany('INSERT INTO platform_conflicts VALUES (?,?,?,?,?,?,?,?,?)', rows)
        meta('platform_conflicts', 'רציף כפול', None, None, d.get('updated'), f'{len(rows)} conflicts (operational stops hidden, as on the site)')

    def feeder():
        stn = get('rail/data/stations.json')
        name = lambda c: (stn.get(str(c)) or [None])[0]  # noqa: E731
        got = []
        for kind, fn in (('wk', 'summary.json'), ('fri', 'summary-fri.json'), ('sat', 'summary-sat.json')):
            try:
                d = get('bus/data/feeder/' + fn)
            except Exception:  # noqa: BLE001 — שישי/מוצ"ש לא תמיד קיימים; ימי חול חובה
                if kind == 'wk':
                    raise
                print('feeder: no', fn, flush=True)
                continue
            R, rows = d['routes'], []
            for mode, lst in d['modes'].items():
                dirs = d['dirs'].get(mode) or {}
                for r in lst:
                    rt = R.get(str(r[2])) or [None] * 6
                    dr = dirs.get(f'{r[0]}|{r[1]}') or [None, None, None]
                    rows.append((kind, mode, r[0], name(r[0]), r[1], dr[0], dr[2], rt[0], rt[1], rt[5] if len(rt) > 5 else None, rt[2], rt[3],
                                 {2: 'feeder', 1: 'terminal'}.get(rt[4]), int(bool(r[3])), r[4], r[5], r[6], r[7], r[8], r[9], r[10]))
            db.executemany(f'INSERT INTO feeder VALUES ({",".join("?" * 21)})', rows)
            meta('feeder_' + kind, 'הקו המזין', (d.get('days') or [None])[0], (d.get('days') or [None])[-1], d.get('built'),
                 f'{kind}: days {", ".join(d.get("days") or [])}; thresholds {d.get("th")} min, walk {d.get("walk")} min')
            got.append(kind)
        if not got:
            raise RuntimeError('no feeder summaries')

    def skip():
        for lst, fn in (('urban', 'data.json'), ('inter', 'data-inter.json'), ('express', 'data-exp.json')):
            try:
                d = get('skip-stops/' + fn)
            except Exception:  # noqa: BLE001 — הקובץ העירוני חובה; האחרים לא תמיד קיימים
                if lst == 'urban':
                    raise
                print('skip-stops: no', fn, flush=True)
                continue
            rows = []
            for it in d.get('items') or []:
                oth = it.get('others') or []
                rows.append((lst, it.get('line'), it.get('dest'), it.get('ty'), it.get('op'), it.get('city'), it.get('stop'), it.get('code'),
                             it.get('dist'), it.get('before'), it.get('after'), (it.get('bstop') or {}).get('n'), (it.get('astop') or {}).get('n'),
                             ', '.join(it.get('skippers') or []), it.get('onum') or len(oth), ', '.join(oth)))
            db.executemany(f'INSERT INTO skipped_stops VALUES ({",".join("?" * 16)})', rows)
            meta('skipped_stops_' + lst, 'הקו המדלג', None, None, d.get('gen'), f'{lst}: {len(rows)} rows')
            _cache.pop('skip-stops/' + fn, None)

    def kavbug():
        base = 'https://transit-freak.github.io/kav-bug/'
        rows = []
        for src, fn in (('country', 'country-scan.json'), ('gps', 'gps-scan.json')):
            d = get(base + fn)
            for it in d.get('issues') or []:
                def f(k):
                    try:
                        return float(it[k]) if it.get(k) not in (None, '') else None
                    except (TypeError, ValueError):
                        return None
                rows.append((src, it.get('line'), it.get('operator'), it.get('rd'), it.get('type') if src == 'country' else 'gps', it.get('from'), it.get('to'),
                             it.get('city') or None, f('lat'), f('lng'), f('excessKm'), f('tripsDay'), f('wasteDayKm'), f('ratio'), it.get('verdict'),
                             it.get('reason'), it.get('since') or it.get('firstDate'), f('share'), it.get('ridesChecked')))
            meta('kavbug_' + src, 'קו באג', None, None, d.get('generatedAt'), f'{len(d.get("issues") or [])} rows')
            _cache.pop(base + fn, None)
        db.executemany(f'INSERT INTO kavbug_issues VALUES ({",".join("?" * 19)})', rows)

    def site_files():
        # רשימת קובצי הנתונים באתר (JSON / CSV), בלי קוד ובלי תיקיות שלא עלו לאתר, כדי שבוחני ידע מה אפשר לקרוא
        api = 'https://api.github.com/repos/Transit-Freak/kav-bochan/git/trees/'

        def tree(sha, rec=True):
            req = urllib.request.Request(api + sha + ('?recursive=1' if rec else ''), headers={'User-Agent': 'bochani-db/1.0', 'Accept': 'application/vnd.github+json'})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        rows = []

        def walk(prefix, sha):
            d = tree(sha)
            if d.get('truncated'):   # תיקייה גדולה מדי לבקשה אחת: כל תת-תיקייה לבד
                flat = tree(sha, False)
                if flat.get('truncated'):
                    raise RuntimeError('folder too big to list: ' + prefix)
                for x in flat['tree']:
                    if x['type'] == 'tree':
                        walk(prefix + x['path'] + '/', x['sha'])
                    elif DATA_FILE.search(x['path']):
                        rows.append((prefix + x['path'], x.get('size') or 0))
                return
            for x in d['tree']:
                if x['type'] == 'blob' and DATA_FILE.search(x['path']):
                    rows.append((prefix + x['path'], x.get('size') or 0))
        for x in tree('main', False)['tree']:
            if x['path'].split('/')[0] in SITE_SKIP:
                continue
            if x['type'] == 'tree':
                walk(x['path'] + '/', x['sha'])
            elif DATA_FILE.search(x['path']):
                rows.append((x['path'], x.get('size') or 0))
        # רק מה שבאמת עולה לאתר: בלי מה שב-.pagesignore, ושתי התיקיות שהאתר שומר מכווצות (pages-deploy.yml)
        req = urllib.request.Request('https://raw.githubusercontent.com/Transit-Freak/kav-bochan/main/.pagesignore', headers={'User-Agent': 'bochani-db/1.0'})
        with urllib.request.urlopen(req, timeout=60) as r:
            rules = [ln.strip() for ln in r.read().decode('utf-8').splitlines() if ln.strip() and not ln.strip().startswith('#')]

        def ignored(path):
            for rule in rules:   # כמו rsync: הכלל הראשון שמתאים קובע
                keep = rule.startswith('+ ')
                pat = rule[2:].strip() if keep else rule
                if pat.startswith('/'):
                    pat = pat[1:]
                    hit = path.startswith(pat) if pat.endswith('/') else fnmatch.fnmatchcase(path, pat)
                else:
                    hit = fnmatch.fnmatchcase(path.rsplit('/', 1)[-1], pat.rstrip('/'))
                if hit:
                    return not keep
            return False
        out = []
        for p, n in rows:
            if ignored(p):
                continue
            if p.endswith('.json') and re.fullmatch(r'(bus/data/days|line-history/data/changes)/[^/]+\.json', p):
                p += '.gz'
            out.append((p, n))
        rows = out
        if len(rows) < 1000:
            raise RuntimeError(f'only {len(rows)} files listed')
        db.executemany('INSERT INTO site_files VALUES (?,?,?)', [(p, p.rsplit('/', 1)[0] if '/' in p else '', (n + 1023) // 1024) for p, n in rows])
        meta('site_files', 'קובצי הנתונים באתר', None, None, None, f'{len(rows)} files')

    def reception():
        d = get('rail/data/reception.json')
        cols, stn = d['cols'], d.get('stations') or {}
        step_km = (d.get('step') or 100) / 1000
        f = 0.55   # ברירת המחדל בדף: קרון דו-קומתי

        def score(struct, dist, spd):
            if struct in ('tunnel', 'covered') or dist is None or dist < 0:
                return 0
            v = 3 if dist < 1500 * f else 2 if dist < 3500 * f else 1 if dist < 6000 * f else 0
            if struct == 'deep':
                v = max(0, v - 2)
            if struct == 'cutting' and v > 0:
                v -= 1
            if spd and spd > 120 and 0 < v < 3:
                v -= 1
            return v
        rows = []
        for key, sg in (d.get('segs') or {}).items():
            a, _, b = key.partition('-')
            for o in d['ops']:
                i, si = cols.index('d_' + o['code']), cols.index('struct')
                km = [0.0] * 4
                for pt in sg.get('pts') or []:
                    dist = pt[i] if i < len(pt) and isinstance(pt[i], (int, float)) else None
                    km[score(pt[si] if si < len(pt) else '', dist, sg.get('spd'))] += step_km
                rows.append((a, b, stn.get(a), stn.get(b), round((sg.get('m') or 0) / 1000, 2), sg.get('n'), sg.get('spd'), o['name'],
                             round(km[3], 1), round(km[2], 1), round(km[1], 1), round(km[0], 1)))
        db.executemany(f'INSERT INTO rail_reception VALUES ({",".join("?" * 12)})', rows)
        meta('rail_reception', 'קליטה ברכבת', None, None, d.get('updated'), f'trains over the last {d.get("days")} days; score per {d.get("step")} m')

    def next_station():
        d = get('next-station/data.json')
        he = {'mismatch': 'אי-התאמה מלאה', 'reversal': 'היפוך / ציון-דרך', 'spelling': 'טעות כתיב', 'streetvar': 'אי-התאמה ברחוב',
              'uncertain': 'ספק / כתיב חלופי', 'closer': 'הצעה כללית'}
        sus = {'mismatch', 'reversal', 'spelling', 'streetvar', 'uncertain'}
        db.executemany('INSERT INTO stop_names VALUES (?,?,?,?,?,?,?)',
                       [(x.get('c'), x.get('n'), x.get('t'), x.get('ms') or x.get('s'), x.get('k'), he.get(x.get('k')), int(x.get('k') in sus))
                        for x in d.get('stops') or []])
        meta('stop_names', 'התחנה הבאה', None, None, d.get('generated'), json.dumps(d.get('counts') or {}, ensure_ascii=False))
        try:
            c = get('next-station/stop-checks.json')
        except Exception as e:  # noqa: BLE001
            print('next-station: no stop-checks', e, flush=True)
            return
        rows = [(x.get('c'), x.get('n'), x.get('t'), 'nohs', 'קווים שמסתיימים כאן בלי יעד לפרסום: ' + ', '.join(x.get('end') or []), ', '.join(x.get('ln') or []))
                for x in c.get('nohs') or []]
        rows += [(x.get('c'), x.get('n'), x.get('t'), 'stype', x.get('why'), ', '.join(x.get('ln') or [])) for x in c.get('stype') or []]
        db.executemany('INSERT INTO stop_checks VALUES (?,?,?,?,?,?)', rows)

    def parks():
        d = get('parks/data/parks.json')
        rows = []
        for x in d:
            sp = x.get('sparts') or {}
            rows.append((x.get('f'), x.get('name'), x.get('city') or None, x.get('area'), x.get('zt'), x.get('score'), sp.get('bl'), sp.get('far'), sp.get('uf'), sp.get('near'),
                         x.get('sf'), x.get('pkd'), x.get('bln'), x.get('blst'), x.get('bl1') if x.get('bl1') is not None else x.get('bl'), x.get('ww'), x.get('nearw'),
                         x.get('in'), x.get('li'), x.get('lg'), x.get('ln'), x.get('dwi'), x.get('dwg'), x.get('la'), x.get('lo')))
        db.executemany('INSERT INTO industrial_zones VALUES (' + ','.join('?' * 25) + ')', rows)
        meta('industrial_zones', 'נגישות אזורי תעשייה', None, None, None, None)

    def rishui():
        try:
            d = get('line-history/data/rishui-state.json')
        except Exception:  # noqa: BLE001
            d = get('https://raw.githubusercontent.com/Transit-Freak/kav-bochan/main/line-history/data/rishui-state.json')
        db.executemany('INSERT OR REPLACE INTO line_rishui VALUES (?,?,?,?)',
                       [(k, (v[0] if len(v) > 0 else None) or None, (v[1] if len(v) > 1 else None) or None, (v[2] if len(v) > 2 else None) or None)
                        for k, v in d['m'].items()])
        meta('line_rishui', 'הקו בזמן', None, d.get('d'), d.get('d'), 'רישוי מערך האוטובוסים, data.gov.il')

    def keep_old(name):
        """מקור שנכשל הלילה: משאירים את הטבלאות שלו מהבנייה הקודמת, ולא מאבדים אותן בגלל תקלה רגעית."""
        if not os.path.exists(path):
            return
        try:
            db.execute('ATTACH DATABASE ? AS old', (f'file:{path}?mode=ro',))
        except sqlite3.Error as e:
            print('could not keep old', name, e, flush=True)
            return
        try:
            have = {r[0] for r in db.execute("SELECT name FROM old.sqlite_master WHERE type='table'")}
            for t in TABLES[name]:
                if t in have:
                    new = [r[1] for r in db.execute(f'PRAGMA main.table_info({t})')]
                    old = {r[1] for r in db.execute(f'PRAGMA old.table_info({t})')}
                    cols = ','.join(c for c in new if c in old)   # עמודה חדשה שלא הייתה במסד הקודם נשארת ריקה
                    db.execute(f'INSERT INTO main.{t} ({cols}) SELECT {cols} FROM old.{t}')
            db.execute(f"INSERT INTO main.meta SELECT dataset, source, period_from, period_to, updated, 'kept from previous build; ' || coalesce(note, '') "
                       f"FROM old.meta WHERE {' OR '.join(['dataset LIKE ?'] * len(TABLES[name]))}", [t + '%' for t in TABLES[name]])
            db.commit()
            done.append(name + ' (old)')
        except sqlite3.Error as e:
            db.rollback()
            print('could not keep old', name, e, flush=True)
        finally:
            try:
                db.execute('DETACH DATABASE old')
            except sqlite3.Error:
                pass

    for name, fn in [('fleet', fleet), ('suspect', suspect), ('line_fleet', lines_fleet), ('city_veh', city_veh), ('reliability', reliability), ('history', history), ('rishui', rishui),
                     ('ridership', riders), ('rail', rail), ('alerts', alerts),
                     ('reliability_more', reliability_more), ('rel_daily', rel_daily), ('speed', speed), ('street_speed', street_speed), ('dep_hourly', dep_hourly), ('stops', stops), ('kavpach', kavpach), ('kavpach_scores', kavpach_scores), ('fares', fares), ('rail_more', rail_more), ('rail_trace', rail_trace), ('lightrail', lightrail),
                     ('line_veh', line_veh), ('fleet_day', fleet_day), ('route_more', route_more), ('validations', validations), ('changes', changes), ('stop_hist', stop_hist),
                     ('ratzif', ratzif), ('feeder', feeder), ('skip', skip), ('reception', reception), ('next_station', next_station), ('parks', parks), ('kavbug', kavbug), ('site_files', site_files)]:
        step(name, fn)
    for sql in ['CREATE INDEX i1 ON vehicles(plate)', 'CREATE INDEX i2 ON line_fleet(line)', 'CREATE INDEX i3 ON route_reliability(route_id)',
                'CREATE INDEX i4 ON routes(line)', 'CREATE INDEX i8 ON line_fleet(operator, line)', 'CREATE INDEX i10 ON line_stops(stop_code)', 'CREATE INDEX i11 ON line_stops(makat)',
                'CREATE INDEX i12 ON schedule(makat)', 'CREATE INDEX i13 ON stops(city)', 'CREATE INDEX i14 ON city_vehicles(city)', 'CREATE INDEX i9 ON route_reliability(period, route_id)', 'CREATE INDEX i5 ON lines_catalog(line)', 'CREATE INDEX i6 ON ridership(makat)', 'CREATE INDEX i7 ON line_changes(line)',
                'CREATE INDEX i15 ON line_vehicles(plate)', 'CREATE INDEX i16 ON line_vehicles(line, cities)', 'CREATE INDEX i17 ON vehicle_lines(plate)',
                'CREATE INDEX i18 ON vehicle_lines(line)', 'CREATE INDEX i19 ON route_hourly(route_id)', 'CREATE INDEX i20 ON route_extra(route_id)',
                'CREATE INDEX i21 ON stop_events(stop_code)', 'CREATE INDEX i22 ON upcoming_changes(line)', 'CREATE INDEX i23 ON line_departures(line, cities)',
                'CREATE INDEX i24 ON alert_lines(makat)', 'CREATE INDEX i25 ON fleet_daily_city(city)', 'CREATE INDEX i26 ON fleet_daily_plates(plate)', 'CREATE INDEX i27 ON fleet_daily_plates(date)',
                'CREATE INDEX i28 ON platform_conflicts(station_code)', 'CREATE INDEX i29 ON feeder(station_code)', 'CREATE INDEX i30 ON skipped_stops(line)',
                'CREATE INDEX i31 ON skipped_stops(stop_code)', 'CREATE INDEX i32 ON stop_names(stop_code)', 'CREATE INDEX i33 ON stop_names(city)', 'CREATE INDEX i34 ON industrial_zones(city)', 'CREATE INDEX i35 ON rail_segment_gain(date, line)', 'CREATE INDEX i36 ON kavbug_issues(line)', 'CREATE INDEX i38 ON route_daily(route_id)', 'CREATE INDEX i37 ON kavbug_issues(rd)', 'CREATE INDEX i39 ON site_files(dir)', 'CREATE INDEX i40 ON kavpach_scores(makat)']:
        db.execute(sql)
    record_build(db, failed)
    db.commit()
    core = {t: db.execute(f'SELECT count(*) FROM {t}').fetchone()[0] for t in ('vehicles', 'routes', 'lines_catalog')}
    db.close()
    if os.path.exists(path) and not all(core.values()):
        os.remove(tmp)   # בנייה כמעט ריקה לא מחליפה מסד טוב
        raise RuntimeError(f'build looks empty, kept the previous database: {core}')
    os.replace(tmp, path)
    _cache.clear()
    try:
        done.append('timetables ' + ','.join(fetch_timetables(os.path.join(os.path.dirname(path), 'tt'))))
    except Exception as e:  # noqa: BLE001 — בלי לוח מדויק בוחני ממשיך עם הלוח של היום ומחר והערכה
        print('timetables failed', type(e).__name__, e, flush=True)
        done.append(f'timetables failed: {type(e).__name__}')
    return done


TT_RELEASE = 'https://github.com/Transit-Freak/kav-bochan/releases/download/gtfs-shared/'


def fetch_timetables(tt_dir):
    """לוח הזמנים המדויק לכל יום בקובץ ה-GTFS (tools/gtfs_timetable.py, בשחרור gtfs-shared): tt-<יום ראשון>.sqlite.
    לוקחים את החדש ואת זה שמכסה את היום (הקובץ שעולה בערב מתחיל מחר), ונשארים 3 לכל היותר."""
    os.makedirs(tt_dir, exist_ok=True)
    today = datetime.datetime.now(ZoneInfo('Asia/Jerusalem')).date()
    infos = {}
    for name in ['info.json'] + [f'info-{today - datetime.timedelta(days=k)}.json' for k in range(3)]:
        try:
            with urllib.request.urlopen(urllib.request.Request(TT_RELEASE + name, headers={'User-Agent': 'bochani-db/1.0'}), timeout=60) as r:
                i = json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                continue
            raise
        if i.get('timetable') and i.get('first_date'):
            infos[i['first_date']] = i
            if i['first_date'] <= today.isoformat():
                break                       # יש לוח שמכסה את היום
    got = []
    for first, i in infos.items():
        out = os.path.join(tt_dir, f'tt-{first}.sqlite')
        sha = i.get('timetable_sha256') or ''
        try:
            with open(out + '.sha') as f:
                have = f.read().strip()
        except OSError:
            have = None
        if os.path.exists(out) and have == sha:
            got.append(first)
            continue
        try:
            with urllib.request.urlopen(urllib.request.Request(TT_RELEASE + i['timetable'], headers={'User-Agent': 'bochani-db/1.0'}), timeout=300) as r:
                raw = r.read()
            if sha and hashlib.sha256(raw).hexdigest() != sha:
                raise RuntimeError('sha256 mismatch')
            with open(out + '.tmp', 'wb') as f:
                f.write(gzip.decompress(raw))
            db = sqlite3.connect(out + '.tmp')
            try:
                db.execute('SELECT first_date, last_date FROM tt_meta').fetchone()[1]
                db.execute('SELECT count(*) FROM tt_trips').fetchone()
            finally:
                db.close()
            os.replace(out + '.tmp', out)
            with open(out + '.sha', 'w') as f:
                f.write(sha)
            got.append(first)
        except Exception as e:  # noqa: BLE001 — קובץ אחד שנכשל (רשת, sha, פגום) לא עוצר את האחרים ואת הניקוי
            print('timetable', first, 'failed', type(e).__name__, e, flush=True)
            if os.path.exists(out):
                got.append(first + '(old)')
    for old in sorted(f for f in os.listdir(tt_dir) if re.fullmatch(r'tt-\d{4}-\d{2}-\d{2}\.sqlite', f))[:-3]:
        for ext in ('', '.sha'):
            try:
                os.remove(os.path.join(tt_dir, old + ext))
            except OSError:
                pass
    return sorted(got)


def refresh_alerts(path):
    """ההתרעות מתעדכנות באתר כל שעה: מחליפים רק את הטבלה שלהן במסד הקיים."""
    _cache.clear()
    A = get('alerts/data/alerts.json')
    _cache.clear()
    causes = A.get('causes') or {}
    with sqlite3.connect(path, timeout=30) as db:
        for t in ('alerts', 'alert_periods', 'alert_stops', 'alert_lines'):
            db.execute(f'DELETE FROM {t}')
        fill_alerts(db, A)
        db.execute("UPDATE meta SET updated=? WHERE dataset='alerts'", (A.get('gen'),))
    return len(A['alerts'])


def fill_alerts(db, A):
    causes = A.get('causes') or {}
    db.executemany('INSERT INTO alerts VALUES (?,?,?,?,?,?,?,?,?,?)', [alert_row(a, causes) for a in A['alerts']])
    db.executemany('INSERT INTO alert_periods VALUES (?,?,?)', alert_periods(A['alerts']))
    db.executemany('INSERT INTO alert_stops VALUES (?,?,?,?)', [(a['id'], str(s[0]), s[1] if len(s) > 1 else None, kind)
                                                                for a in A['alerts'] for kind, key in (('removed', 'rm'), ('added', 'add'))
                                                                for s in a.get(key) or [] if s])
    db.executemany('INSERT INTO alert_lines VALUES (?,?,?,?,?)', [(a['id'], str(l[0]), l[1] if len(l) > 1 else None,
                                                                   (l[1] or '').split('-')[0] if len(l) > 1 and l[1] else None, l[2] if len(l) > 2 else None)
                                                                  for a in A['alerts'] for l in a.get('lines') or [] if l])


def alert_periods(alerts):
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo('Asia/Jerusalem')
    except Exception:  # noqa: BLE001
        tz = datetime.timezone(datetime.timedelta(hours=2))
    f = lambda t: datetime.datetime.fromtimestamp(t, tz).strftime('%Y-%m-%d %H:%M')  # noqa: E731
    return [(a['id'], f(p[0]), f(p[1])) for a in alerts for p in a.get('per') or [] if len(p) == 2]


def alert_row(a, causes):
    return (a['id'], causes.get(a.get('cause'), a.get('cause')), a.get('kind'), (a.get('h') or '').strip(), a.get('s'), a.get('e'),
            ', '.join(a.get('ag') or []), ', '.join(sorted({str(l[0]) for l in a.get('lines') or [] if l and l[0]})), len(a.get('rm') or []),
            (a.get('d') or '').strip() or None)


if __name__ == '__main__':
    t = time.time()
    print('built', build(sys.argv[1]), f'{time.time() - t:.0f}s', flush=True)
