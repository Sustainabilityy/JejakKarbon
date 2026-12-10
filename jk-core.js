(function(root) {
  'use strict';

  function truncTo(val, decimals) {
    if (typeof val !== 'number' || !isFinite(val) || val < 0) return 0;
    var factor = Math.pow(10, decimals || 0);
    return Math.floor((val + 1e-9) * factor) / factor;
  }

  function linearAqi(c, bpList) {
    if (typeof c !== 'number' || !isFinite(c) || c < 0) return null;
    for (var i = 0; i < bpList.length; i++) {
      var bp = bpList[i];
      if (c >= bp[0] && c <= bp[1]) {
        var raw = ((bp[3] - bp[2]) / (bp[1] - bp[0])) * (c - bp[0]) + bp[2];
        return Math.round(raw);
      }
    }
    var last = bpList[bpList.length - 1];
    if (c > last[1]) {
      var extra = ((500 - last[2]) / Math.max(1e-6, last[1] - last[0])) * (c - last[0]) + last[2];
      return Math.min(500, Math.max(last[3], Math.round(extra)));
    }
    return 0;
  }

  // Official US EPA 2024 Final Rule PM2.5 Breakpoints (ug/m3, 0.1 resolution)
  var PM25_BP = [
    [0.0, 9.0, 0, 50],
    [9.1, 35.4, 51, 100],
    [35.5, 55.4, 101, 150],
    [55.5, 125.4, 151, 200],
    [125.5, 225.4, 201, 300],
    [225.5, 325.4, 301, 500]
  ];

  // US EPA PM10 Breakpoints (ug/m3, integer resolution)
  var PM10_BP = [
    [0, 54, 0, 50],
    [55, 154, 51, 100],
    [155, 254, 101, 150],
    [255, 354, 151, 200],
    [355, 424, 201, 300],
    [425, 604, 301, 500]
  ];

  // US EPA O3 8-hr and 1-hr Breakpoints (ppm, 0.001 resolution)
  var O3_8H_BP = [
    [0.000, 0.054, 0, 50],
    [0.055, 0.070, 51, 100],
    [0.071, 0.085, 101, 150],
    [0.086, 0.105, 151, 200],
    [0.106, 0.200, 201, 300]
  ];
  var O3_1H_BP = [
    [0.125, 0.164, 101, 150],
    [0.165, 0.204, 151, 200],
    [0.205, 0.404, 201, 300],
    [0.405, 0.604, 301, 500]
  ];

  // US EPA NO2 Breakpoints (ppb, integer resolution)
  var NO2_BP = [
    [0, 53, 0, 50],
    [54, 100, 51, 100],
    [101, 360, 101, 150],
    [361, 649, 151, 200],
    [650, 1249, 201, 300],
    [1250, 2049, 301, 500]
  ];

  // US EPA CO Breakpoints (ppm, 0.1 resolution)
  var CO_BP = [
    [0.0, 4.4, 0, 50],
    [4.5, 9.4, 51, 100],
    [9.5, 12.4, 101, 150],
    [12.5, 15.4, 151, 200],
    [15.5, 30.4, 201, 300],
    [30.5, 50.4, 301, 500]
  ];

  // US EPA SO2 Breakpoints (ppb, integer resolution)
  var SO2_BP = [
    [0, 35, 0, 50],
    [36, 75, 51, 100],
    [76, 185, 101, 150],
    [186, 304, 151, 200],
    [305, 604, 201, 300],
    [605, 1004, 301, 500]
  ];

  function computePm25SubIndex(ugm3) {
    if (typeof ugm3 !== 'number' || !isFinite(ugm3) || ugm3 < 0) return null;
    return linearAqi(truncTo(ugm3, 1), PM25_BP);
  }

  function computePm10SubIndex(ugm3) {
    if (typeof ugm3 !== 'number' || !isFinite(ugm3) || ugm3 < 0) return null;
    return linearAqi(truncTo(ugm3, 0), PM10_BP);
  }

  function computeOzoneSubIndex(ugm3) {
    if (typeof ugm3 !== 'number' || !isFinite(ugm3) || ugm3 < 0) return null;
    // MW O3 = 48.00 g/mol at 25C, 1 atm (molar vol 24.45 L)
    var ppm = truncTo((ugm3 / 1000) * (24.45 / 48.0), 3);
    var idx8 = ppm <= 0.200 ? linearAqi(ppm, O3_8H_BP) : null;
    var idx1 = ppm >= 0.125 ? linearAqi(ppm, O3_1H_BP) : null;
    if (idx8 === null && idx1 === null) return 0;
    return Math.max(idx8 || 0, idx1 || 0);
  }

  function computeNo2SubIndex(ugm3) {
    if (typeof ugm3 !== 'number' || !isFinite(ugm3) || ugm3 < 0) return null;
    // MW NO2 = 46.0055 g/mol
    var ppb = truncTo(ugm3 * (24.45 / 46.0055), 0);
    return linearAqi(ppb, NO2_BP);
  }

  function computeCoSubIndex(ugm3) {
    if (typeof ugm3 !== 'number' || !isFinite(ugm3) || ugm3 < 0) return null;
    // MW CO = 28.0101 g/mol
    var ppm = truncTo((ugm3 / 1000) * (24.45 / 28.0101), 1);
    return linearAqi(ppm, CO_BP);
  }

  function computeSo2SubIndex(ugm3) {
    if (typeof ugm3 !== 'number' || !isFinite(ugm3) || ugm3 < 0) return null;
    // MW SO2 = 64.066 g/mol
    var ppb = truncTo(ugm3 * (24.45 / 64.066), 0);
    return linearAqi(ppb, SO2_BP);
  }

  function computePmNowCast(hourlyValues) {
    if (!Array.isArray(hourlyValues) || !hourlyValues.length) return null;
    var slice = hourlyValues.slice(-12);
    var n = slice.length;
    var validRecent3 = 0;
    for (var r = Math.max(0, n - 3); r < n; r++) {
      if (typeof slice[r] === 'number' && isFinite(slice[r]) && slice[r] >= 0) {
        validRecent3++;
      }
    }
    if (validRecent3 < 2) {
      var last = slice[n - 1];
      return (typeof last === 'number' && isFinite(last) && last >= 0) ? last : null;
    }

    var vals = [];
    for (var i = 0; i < n; i++) {
      var v = slice[i];
      if (typeof v === 'number' && isFinite(v) && v >= 0) {
        vals.push({ val: v, age: (n - 1) - i });
      }
    }
    if (!vals.length) return null;
    var cMax = vals[0].val;
    var cMin = vals[0].val;
    for (var j = 1; j < vals.length; j++) {
      if (vals[j].val > cMax) cMax = vals[j].val;
      if (vals[j].val < cMin) cMin = vals[j].val;
    }
    var w = cMax > 0 ? Math.max(0.5, 1 - ((cMax - cMin) / cMax)) : 1;
    var numSum = 0;
    var denSum = 0;
    for (var k = 0; k < vals.length; k++) {
      var wt = Math.pow(w, vals[k].age);
      numSum += vals[k].val * wt;
      denSum += wt;
    }
    return denSum > 0 ? Number((numSum / denSum).toFixed(2)) : null;
  }

  var POLLUTANT_META = {
    pm2_5: 'PM2.5',
    pm10: 'PM10',
    ozone: 'O₃',
    nitrogen_dioxide: 'NO₂',
    carbon_monoxide: 'CO',
    sulphur_dioxide: 'SO₂'
  };

  function computeCompositeUsAqi(pollutants) {
    var p = pollutants || {};
    var subIndices = {
      pm2_5: computePm25SubIndex(p.pm2_5),
      pm10: computePm10SubIndex(p.pm10),
      ozone: computeOzoneSubIndex(p.ozone),
      nitrogen_dioxide: computeNo2SubIndex(p.nitrogen_dioxide),
      carbon_monoxide: computeCoSubIndex(p.carbon_monoxide),
      sulphur_dioxide: computeSo2SubIndex(p.sulphur_dioxide)
    };

    var maxAqi = null;
    var dominantKey = 'pm2_5';
    var keys = Object.keys(subIndices);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var s = subIndices[k];
      if (typeof s === 'number' && isFinite(s)) {
        if (maxAqi === null || s > maxAqi) {
          maxAqi = s;
          dominantKey = k;
        }
      }
    }

    var finalAqi = maxAqi !== null ? maxAqi : 0;
    return {
      aqi: finalAqi,
      dominantKey: dominantKey,
      dominantLabel: POLLUTANT_META[dominantKey] || 'PM2.5',
      dominantSubIndex: finalAqi,
      subIndices: subIndices
    };
  }

  function computeScaleMarkerPercent(usAqi) {
    var v = typeof usAqi === 'number' && isFinite(usAqi) ? Math.max(0, usAqi) : 0;
    var seg = 100 / 6; // 16.6667% per segment
    var pct = 0;
    if (v <= 50) {
      pct = (v / 50) * seg;
    } else if (v <= 100) {
      pct = seg + ((v - 50) / 50) * seg;
    } else if (v <= 150) {
      pct = 2 * seg + ((v - 100) / 50) * seg;
    } else if (v <= 200) {
      pct = 3 * seg + ((v - 150) / 50) * seg;
    } else if (v <= 300) {
      pct = 4 * seg + ((v - 200) / 100) * seg;
    } else {
      pct = 5 * seg + (Math.min(200, v - 300) / 200) * seg;
    }
    return Math.max(2, Math.min(98, Number(pct.toFixed(1))));
  }

  function prevIsoDay(iso) {
    var parts = String(iso || '').split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '';
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    dt.setUTCDate(dt.getUTCDate() - 1);
    return dt.toISOString().slice(0, 10);
  }

  function computeDailyCheckinStreak(records, contributions, todayISO, extraDates) {
    var dateRe = /^\d{4}-\d{2}-\d{2}$/;
    var dateSet = {};
    var refToday = dateRe.test(String(todayISO || '')) ? String(todayISO) : new Date().toISOString().slice(0, 10);

    function addDate(d) {
      if (dateRe.test(String(d || '')) && String(d) <= refToday) {
        dateSet[String(d)] = true;
      }
    }

    if (Array.isArray(records)) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r && r.date) addDate(r.date);
      }
    }
    if (Array.isArray(contributions)) {
      for (var j = 0; j < contributions.length; j++) {
        var c = contributions[j];
        if (c && c.date) addDate(c.date);
      }
    }
    if (Array.isArray(extraDates)) {
      for (var k = 0; k < extraDates.length; k++) {
        addDate(extraDates[k]);
      }
    }

    var sortedAsc = Object.keys(dateSet).sort();
    var totalActiveDays = sortedAsc.length;
    var checkedInToday = !!dateSet[refToday];
    var yesterday = prevIsoDay(refToday);

    var streakDays = 0;
    var cursor = checkedInToday ? refToday : (dateSet[yesterday] ? yesterday : null);
    while (cursor && dateSet[cursor]) {
      streakDays++;
      cursor = prevIsoDay(cursor);
    }

    var bestStreak = 0;
    var run = 0;
    for (var s = 0; s < sortedAsc.length; s++) {
      if (s === 0) {
        run = 1;
      } else {
        run = (prevIsoDay(sortedAsc[s]) === sortedAsc[s - 1]) ? (run + 1) : 1;
      }
      if (run > bestStreak) bestStreak = run;
    }

    return {
      streakDays: streakDays,
      bestStreak: bestStreak,
      totalActiveDays: totalActiveDays,
      checkedInToday: checkedInToday,
      atRiskToday: !checkedInToday && streakDays > 0
    };
  }

  function evaluateDailyChecklist(params) {
    var p = params || {};
    var f = p.formValues || {};
    var m = p.manualDoneMap || {};
    var n = function(x) {
      var v = Number(x);
      return isFinite(v) && v > 0 ? v : 0;
    };

    var transportFilled = (n(f.motorGo) + n(f.motorBack) + n(f.motorMob) + n(f.carGo) + n(f.carBack) + n(f.carMob)) > 0;
    var devicesFilled = (n(f.laptopHours) + n(f.phoneHours)) > 0;
    var officeFilled = (n(f.acHours) + n(f.lampHours) + n(f.tvHours) + n(f.poolGo) + n(f.poolBack)) > 0;
    var savedDone = !!p.isSavedForDate;

    var steps = [
      {
        id: 'transport',
        label: 'Transportasi Pribadi',
        auto: transportFilled,
        manual: !!m.transport,
        done: transportFilled || !!m.transport,
        hint: transportFilled ? 'Terisi otomatis dari jarak kendaraan' : (m.transport ? 'Dikonfirmasi manual (tidak berkendara)' : 'Isi km atau ketuk untuk konfirmasi')
      },
      {
        id: 'devices',
        label: 'Perangkat Kerja',
        auto: devicesFilled,
        manual: !!m.devices,
        done: devicesFilled || !!m.devices,
        hint: devicesFilled ? 'Terisi otomatis dari durasi perangkat' : (m.devices ? 'Dikonfirmasi manual' : 'Isi jam laptop/ponsel atau tandai selesai')
      },
      {
        id: 'office',
        label: 'Fasilitas & Carpool',
        auto: officeFilled,
        manual: !!m.office,
        done: officeFilled || !!m.office,
        hint: officeFilled ? 'Terisi otomatis dari aktivitas kantor' : (m.office ? 'Dikonfirmasi manual (WFH / Nihil)' : 'Isi pemakaian kantor atau tandai WFH')
      },
      {
        id: 'saved',
        label: 'Simpan Catatan Harian',
        auto: savedDone,
        manual: false,
        done: savedDone,
        hint: savedDone ? 'Tersimpan untuk tanggal terpilih' : 'Klik tombol simpan di bawah'
      }
    ];

    var completedCount = 0;
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].done) completedCount++;
    }
    var totalCount = steps.length;
    return {
      steps: steps,
      completedCount: completedCount,
      totalCount: totalCount,
      percent: Math.round((completedCount / totalCount) * 100),
      isAllComplete: completedCount === totalCount
    };
  }

  function resolveIndoTzAbbr(tzAbbr, utcOffsetSeconds, timeZone) {
    var abbr = String(tzAbbr || '').toUpperCase();
    if (abbr === 'WIB' || abbr === 'WITA' || abbr === 'WIT') return abbr;
    if (timeZone === 'Asia/Jakarta' || timeZone === 'Asia/Pontianak') return 'WIB';
    if (timeZone === 'Asia/Makassar') return 'WITA';
    if (timeZone === 'Asia/Jayapura') return 'WIT';
    if (typeof utcOffsetSeconds === 'number' && isFinite(utcOffsetSeconds)) {
      var hrs = Math.round(utcOffsetSeconds / 3600);
      if (hrs === 7) return 'WIB';
      if (hrs === 8) return 'WITA';
      if (hrs === 9) return 'WIT';
    }
    return abbr || 'WIB';
  }

  function resolveLocationClock(timeZone, utcOffsetSeconds, nowDate, tzAbbr) {
    var now = (nowDate && typeof nowDate.getTime === 'function' && isFinite(nowDate.getTime())) ? nowDate : new Date();
    var tz = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : '';
    var offsetSec = (typeof utcOffsetSeconds === 'number' && isFinite(utcOffsetSeconds)) ? utcOffsetSeconds : 25200;

    var year, month, day, hour, minute;
    var resolved = false;
    if (tz && typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
      try {
        var fmt = new Intl.DateTimeFormat('en-CA', {
          timeZone: tz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23'
        });
        var parts = fmt.formatToParts(now);
        var map = {};
        for (var i = 0; i < parts.length; i++) {
          map[parts[i].type] = parts[i].value;
        }
        if (map.year && map.month && map.day && map.hour !== undefined && map.minute !== undefined) {
          year = map.year;
          month = map.month;
          day = map.day;
          hour = String(Number(map.hour) % 24).padStart(2, '0');
          minute = String(Number(map.minute)).padStart(2, '0');
          resolved = true;
        }
      } catch (e) {}
    }

    if (!resolved) {
      var shifted = new Date(now.getTime() + offsetSec * 1000);
      year = String(shifted.getUTCFullYear());
      month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
      day = String(shifted.getUTCDate()).padStart(2, '0');
      hour = String(shifted.getUTCHours()).padStart(2, '0');
      minute = String(shifted.getUTCMinutes()).padStart(2, '0');
    }

    var minNum = Math.max(0, Math.min(59, Number(minute) || 0));
    var nextHourDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour) + 1, 0));
    var ny = nextHourDate.getUTCFullYear();
    var nm = String(nextHourDate.getUTCMonth() + 1).padStart(2, '0');
    var nd = String(nextHourDate.getUTCDate()).padStart(2, '0');
    var nh = String(nextHourDate.getUTCHours()).padStart(2, '0');

    return {
      isoDate: year + '-' + month + '-' + day,
      isoHour: year + '-' + month + '-' + day + 'T' + hour + ':00',
      nextIsoHour: ny + '-' + nm + '-' + nd + 'T' + nh + ':00',
      isoMinute: year + '-' + month + '-' + day + 'T' + hour + ':' + minute,
      hourText: hour + ':00',
      displayTime: hour + '.' + minute,
      minuteFraction: minNum / 60,
      tzLabel: resolveIndoTzAbbr(tzAbbr, offsetSec, tz)
    };
  }

  function interpolateRealTimePollutants(hourly, clockInfo, fallbackCurrent) {
    var h = hourly || {};
    var cur = fallbackCurrent || {};
    var times = Array.isArray(h.time) ? h.time : [];
    var targetHour = (clockInfo && clockInfo.isoHour) ? clockInfo.isoHour : (cur.time || '');
    var frac = (clockInfo && typeof clockInfo.minuteFraction === 'number' && isFinite(clockInfo.minuteFraction))
      ? Math.max(0, Math.min(0.999, clockInfo.minuteFraction))
      : 0;

    var idx0 = -1;
    if (times.length) {
      for (var i = 0; i < times.length; i++) {
        var t = String(times[i] || '');
        if (t === targetHour) {
          idx0 = i;
          break;
        }
        if (targetHour && t <= targetHour) {
          idx0 = i;
        }
      }
      if (idx0 === -1) {
        idx0 = Math.max(0, times.length - 1);
      }
    }

    var idx1 = (idx0 >= 0 && idx0 + 1 < times.length) ? idx0 + 1 : -1;
    var keys = ['pm2_5', 'pm10', 'ozone', 'nitrogen_dioxide', 'carbon_monoxide', 'sulphur_dioxide'];
    var currentPollutants = {};
    var interpolated = false;

    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      var arr = Array.isArray(h[key]) ? h[key] : null;
      var v0 = (arr && idx0 >= 0 && typeof arr[idx0] === 'number' && isFinite(arr[idx0])) ? arr[idx0] : null;
      var v1 = (arr && idx1 >= 0 && typeof arr[idx1] === 'number' && isFinite(arr[idx1])) ? arr[idx1] : null;
      var fb = (typeof cur[key] === 'number' && isFinite(cur[key])) ? cur[key] : null;

      if (v0 !== null && v1 !== null) {
        var blended = v0 + (v1 - v0) * frac;
        currentPollutants[key] = Number(blended.toFixed(key === 'carbon_monoxide' ? 0 : 2));
        if (frac > 0) interpolated = true;
      } else if (v0 !== null) {
        currentPollutants[key] = v0;
      } else {
        currentPollutants[key] = fb;
      }
    }

    var stationHour = (idx0 >= 0 && times[idx0]) ? String(times[idx0]) : String(cur.time || targetHour || '');
    return {
      currentPollutants: currentPollutants,
      observedEndIndex: idx0,
      stationHour: stationHour,
      stationHourLabel: stationHour.indexOf('T') !== -1 ? stationHour.split('T')[1].slice(0, 5) : stationHour,
      isInterpolated: interpolated
    };
  }

  function computeMeanRecent(values, count) {
    if (!Array.isArray(values) || !values.length) return null;
    var slice = values.slice(-count);
    var sum = 0;
    var n = 0;
    for (var i = 0; i < slice.length; i++) {
      var v = slice[i];
      if (typeof v === 'number' && isFinite(v) && v >= 0) {
        sum += v;
        n++;
      }
    }
    return n > 0 ? Number((sum / n).toFixed(2)) : null;
  }

  function computeRealtimeUsAqi(hourlyObserved, currentInterpolated) {
    var cur = currentInterpolated || {};
    var h = hourlyObserved || {};

    var pm25Hist = Array.isArray(h.pm2_5) ? h.pm2_5.slice() : [];
    var pm10Hist = Array.isArray(h.pm10) ? h.pm10.slice() : [];
    var o3Hist = Array.isArray(h.ozone) ? h.ozone.slice() : [];

    if (typeof cur.pm2_5 === 'number' && isFinite(cur.pm2_5)) {
      if (pm25Hist.length) pm25Hist[pm25Hist.length - 1] = cur.pm2_5;
      else pm25Hist.push(cur.pm2_5);
    }
    if (typeof cur.pm10 === 'number' && isFinite(cur.pm10)) {
      if (pm10Hist.length) pm10Hist[pm10Hist.length - 1] = cur.pm10;
      else pm10Hist.push(cur.pm10);
    }
    if (typeof cur.ozone === 'number' && isFinite(cur.ozone)) {
      if (o3Hist.length) o3Hist[o3Hist.length - 1] = cur.ozone;
      else o3Hist.push(cur.ozone);
    }

    var nowCastPm25 = pm25Hist.length >= 2 ? computePmNowCast(pm25Hist) : cur.pm2_5;
    if (nowCastPm25 === null || nowCastPm25 === undefined) nowCastPm25 = cur.pm2_5;

    var nowCastPm10 = pm10Hist.length >= 2 ? computePmNowCast(pm10Hist) : cur.pm10;
    if (nowCastPm10 === null || nowCastPm10 === undefined) nowCastPm10 = cur.pm10;

    var ozone8h = o3Hist.length >= 2 ? computeMeanRecent(o3Hist, 8) : cur.ozone;
    if (ozone8h === null || ozone8h === undefined) ozone8h = cur.ozone;

    // For O3, EPA takes max of 8-hour rolling avg (up to 0.200 ppm) and 1-hour instantaneous (>= 0.125 ppm)
    var o3Sub8 = computeOzoneSubIndex(ozone8h);
    var o3Sub1 = (typeof cur.ozone === 'number' && isFinite(cur.ozone) && (cur.ozone / 1000) * (24.45 / 48.0) >= 0.125)
      ? computeOzoneSubIndex(cur.ozone)
      : null;
    var finalO3Sub = (o3Sub8 === null && o3Sub1 === null) ? null : Math.max(o3Sub8 || 0, o3Sub1 || 0);

    var subIndices = {
      pm2_5: computePm25SubIndex(nowCastPm25),
      pm10: computePm10SubIndex(nowCastPm10),
      ozone: finalO3Sub,
      nitrogen_dioxide: computeNo2SubIndex(cur.nitrogen_dioxide),
      carbon_monoxide: computeCoSubIndex(cur.carbon_monoxide),
      sulphur_dioxide: computeSo2SubIndex(cur.sulphur_dioxide)
    };

    var maxAqi = null;
    var dominantKey = 'pm2_5';
    var keys = Object.keys(subIndices);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var s = subIndices[k];
      if (typeof s === 'number' && isFinite(s)) {
        if (maxAqi === null || s > maxAqi) {
          maxAqi = s;
          dominantKey = k;
        }
      }
    }

    var finalAqi = maxAqi !== null ? maxAqi : 0;
    return {
      aqi: finalAqi,
      dominantKey: dominantKey,
      dominantLabel: POLLUTANT_META[dominantKey] || 'PM2.5',
      dominantSubIndex: finalAqi,
      subIndices: subIndices,
      nowCastPm25: nowCastPm25 !== null && nowCastPm25 !== undefined ? Number(nowCastPm25) : null,
      nowCastPm10: nowCastPm10 !== null && nowCastPm10 !== undefined ? Number(nowCastPm10) : null,
      ozone8h: ozone8h !== null && ozone8h !== undefined ? Number(ozone8h) : null,
      instantPm25Aqi: computePm25SubIndex(cur.pm2_5)
    };
  }

  root.JKCore = {
    truncTo: truncTo,
    computePm25SubIndex: computePm25SubIndex,
    computePm10SubIndex: computePm10SubIndex,
    computeOzoneSubIndex: computeOzoneSubIndex,
    computeNo2SubIndex: computeNo2SubIndex,
    computeCoSubIndex: computeCoSubIndex,
    computeSo2SubIndex: computeSo2SubIndex,
    computePmNowCast: computePmNowCast,
    computeCompositeUsAqi: computeCompositeUsAqi,
    computeRealtimeUsAqi: computeRealtimeUsAqi,
    resolveLocationClock: resolveLocationClock,
    interpolateRealTimePollutants: interpolateRealTimePollutants,
    computeScaleMarkerPercent: computeScaleMarkerPercent,
    computeDailyCheckinStreak: computeDailyCheckinStreak,
    evaluateDailyChecklist: evaluateDailyChecklist
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
