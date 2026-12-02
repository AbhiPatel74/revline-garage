/**
 * REVLINE VEHICLE — Supabase JS v2 Data Layer + Realtime Sync
 *
 * Uses the Legacy anon JWT key and official @supabase/supabase-js@2 CDN client.
 * All database reads and writes await the live Supabase response directly with
 * explicit error propagation (no silent localStorage fallbacks on DB operations).
 */
(function (global) {
  'use strict';

  const SUPABASE_URL =
    (global.REVLINE_CONFIG && global.REVLINE_CONFIG.url) ||
    'https://ziekqvbpdzfylvkcohkx.supabase.co';
  const SUPABASE_ANON_KEY =
    (global.REVLINE_CONFIG && global.REVLINE_CONFIG.anonKey) ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InppZWtxdmJwZHpmeWx2a2NvaGt4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMDE3MzAsImV4cCI6MjExMTc3NzczMH0.qeZkT8vbnfJyZfe6tKxnLOyAnsEPMWceCLX-Y69WYHo';

  const STORAGE_KEYS = {
    CUSTOMER_SESSION: 'revline_customer_session_v1',
    DISMISSED_READY_IDS: 'revline_dismissed_ready_v1'
  };

  let supabaseClient = null;
  let realtimeChannel = null;

  function initSupabaseClient() {
    if (supabaseClient) return supabaseClient;
    if (global.supabase && typeof global.supabase.createClient === 'function') {
      const baseUrl = String(SUPABASE_URL).replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
      supabaseClient = global.supabase.createClient(baseUrl, SUPABASE_ANON_KEY);
      global.supabaseClient = supabaseClient;
    }
    return supabaseClient;
  }

  // Initialize eagerly when @supabase/supabase-js@2 CDN is loaded
  initSupabaseClient();

  function getClientOrError() {
    const client = initSupabaseClient();
    if (!client) {
      return {
        client: null,
        error: 'Supabase JS v2 client failed to initialize. Check network or CDN script.'
      };
    }
    return { client, error: null };
  }

  function isSupabaseConfigured() {
    return Boolean(initSupabaseClient());
  }

  function normalizeRegNumber(reg) {
    return String(reg || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
  }

  function normalizeMobile(mobile) {
    return String(mobile || '').replace(/\D/g, '').slice(0, 10);
  }

  function readJsonStorage(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeJsonStorage(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function getOrdinalSuffix(n) {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return 'th';
    switch (n % 10) {
      case 1:
        return 'st';
      case 2:
        return 'nd';
      case 3:
        return 'rd';
      default:
        return 'th';
    }
  }

  function computeVisitPricing(priorCompletedVisits) {
    const prior = Math.max(0, Number(priorCompletedVisits || 0));
    const nextVisitNumber = prior + 1;

    if (nextVisitNumber === 1) {
      return {
        priorVisits: 0,
        visitNumber: 1,
        visitLabel: '1st Visit',
        discountPercent: 0,
        serviceFee: 1500,
        ruleSummary: 'Base Charge (1st Visit)'
      };
    }
    if (nextVisitNumber === 2) {
      return {
        priorVisits: 1,
        visitNumber: 2,
        visitLabel: '2nd Visit',
        discountPercent: 50,
        serviceFee: 750,
        ruleSummary: '50% Repeat-Visit Discount'
      };
    }
    return {
      priorVisits: prior,
      visitNumber: nextVisitNumber,
      visitLabel: `${nextVisitNumber}${getOrdinalSuffix(nextVisitNumber)} Visit`,
      discountPercent: 0,
      serviceFee: 1500,
      ruleSummary: 'Standard Full Charge (3rd+ Visit)'
    };
  }

  // =========================================================================
  // 1. CUSTOMER SIGN UP & DIRECT LOGIN (`customers` table)
  // =========================================================================
  async function findRegisteredCustomer(mobile) {
    const clean = normalizeMobile(mobile);
    if (!/^\d{10}$/.test(clean)) return { profile: null, error: null };

    const { client, error: initErr } = getClientOrError();
    if (initErr) return { profile: null, error: initErr };

    try {
      const { data, error } = await client
        .from('customers')
        .select('full_name, mobile_number, otp_verified, created_at')
        .eq('mobile_number', clean)
        .maybeSingle();

      if (error) {
        return { profile: null, error: error.message };
      }

      if (data && data.otp_verified !== false) {
        return {
          profile: {
            name: data.full_name,
            mobile: data.mobile_number,
            otpVerified: true,
            createdAt: data.created_at || new Date().toISOString()
          },
          error: null
        };
      }

      return { profile: null, error: null };
    } catch (err) {
      return { profile: null, error: err.message || 'Failed to query customers table.' };
    }
  }

  async function registerCustomerProfile(name, mobile) {
    const clean = normalizeMobile(mobile);
    const cleanName = String(name || '').trim();

    const { client, error: initErr } = getClientOrError();
    if (initErr) return { profile: null, error: initErr };

    try {
      const { data, error } = await client
        .from('customers')
        .upsert(
          [
            {
              full_name: cleanName,
              mobile_number: clean,
              otp_verified: true
            }
          ],
          { onConflict: 'mobile_number' }
        )
        .select();

      if (error) {
        return { profile: null, error: error.message };
      }

      const row = Array.isArray(data) ? data[0] : data;
      return {
        profile: {
          name: (row && row.full_name) || cleanName,
          mobile: (row && row.mobile_number) || clean,
          otpVerified: true,
          createdAt: (row && row.created_at) || new Date().toISOString()
        },
        error: null
      };
    } catch (err) {
      return { profile: null, error: err.message || 'Failed to save customer profile to Supabase.' };
    }
  }

  // =========================================================================
  // 2. REPEAT VEHICLE VISIT CHECK & SERVICE BOOKING (`garage_bookings` table)
  // =========================================================================
  async function checkVehicleVisits(registrationNumber) {
    const normalized = normalizeRegNumber(registrationNumber);
    if (!normalized) {
      return {
        regNumber: '',
        ...computeVisitPricing(0),
        error: null
      };
    }

    const { client, error: initErr } = getClientOrError();
    if (initErr) {
      return {
        regNumber: normalized,
        ...computeVisitPricing(0),
        error: initErr
      };
    }

    try {
      const { count, error } = await client
        .from('garage_bookings')
        .select('id', { count: 'exact', head: true })
        .eq('vehicle_reg_number', normalized);

      if (error) {
        return {
          regNumber: normalized,
          ...computeVisitPricing(0),
          error: error.message
        };
      }

      return {
        regNumber: normalized,
        ...computeVisitPricing(count || 0),
        error: null
      };
    } catch (err) {
      return {
        regNumber: normalized,
        ...computeVisitPricing(0),
        error: err.message || 'Failed to check vehicle visits in Supabase.'
      };
    }
  }

  async function saveBooking(bookingRecord) {
    const normalizedReg = normalizeRegNumber(bookingRecord.vehicleReg);
    const cleanMobile = normalizeMobile(bookingRecord.customerMobile);

    const { client, error: initErr } = getClientOrError();
    if (initErr) return { record: null, error: initErr };

    const payload = {
      invoice_id: bookingRecord.invoiceId,
      customer_name: bookingRecord.customerName,
      mobile_number: cleanMobile,
      vehicle_type: bookingRecord.vehicleType,
      vehicle_model: bookingRecord.vehicleModel,
      vehicle_reg_number: normalizedReg,
      service_type: bookingRecord.serviceType,
      time_slot: bookingRecord.slot,
      visit_number: Number(bookingRecord.visitNumber || 1),
      amount: Number(bookingRecord.serviceFee),
      payment_mode: bookingRecord.paymentMode
    };

    try {
      const { data, error } = await client
        .from('garage_bookings')
        .insert([payload])
        .select();

      if (error) {
        return { record: null, error: error.message };
      }

      const savedRow = Array.isArray(data) ? data[0] : data;
      return {
        record: savedRow ? mapGarageRow(savedRow) : bookingRecord,
        error: null
      };
    } catch (err) {
      return { record: null, error: err.message || 'Failed to insert garage booking.' };
    }
  }

  // =========================================================================
  // 3. MINI-CAFE ORDERS & LIVE ORDER READY (`cafe_orders` table)
  // =========================================================================
  function mapCafeRow(row) {
    return {
      recordType: 'cafe',
      invoiceId: row.order_id || '',
      customerName: row.customer_name || '',
      customerMobile: row.mobile_number || '',
      items: Array.isArray(row.items) ? row.items : [],
      cafeFee: Number(row.total_amount ?? 0),
      paymentMode: row.payment_mode || 'QR',
      status: row.status === 'Ready' ? 'Ready' : 'Pending',
      notified: Boolean(row.notified),
      createdAt: row.created_at || new Date().toISOString()
    };
  }

  async function saveCafeOrder(cafeOrderRecord) {
    const cleanMobile = normalizeMobile(cafeOrderRecord.customerMobile);

    const { client, error: initErr } = getClientOrError();
    if (initErr) return { record: null, error: initErr };

    const payload = {
      order_id: cafeOrderRecord.invoiceId,
      customer_name: cafeOrderRecord.customerName,
      mobile_number: cleanMobile,
      items: Array.isArray(cafeOrderRecord.items) ? cafeOrderRecord.items : [],
      total_amount: Number(cafeOrderRecord.cafeFee),
      payment_mode: cafeOrderRecord.paymentMode,
      status: 'Pending',
      notified: false
    };

    try {
      const { data, error } = await client
        .from('cafe_orders')
        .insert([payload])
        .select();

      if (error) {
        return { record: null, error: error.message };
      }

      const savedRow = Array.isArray(data) ? data[0] : data;
      return {
        record: savedRow ? mapCafeRow(savedRow) : cafeOrderRecord,
        error: null
      };
    } catch (err) {
      return { record: null, error: err.message || 'Failed to insert cafe order.' };
    }
  }

  async function fetchCafeOrders() {
    const { client, error: initErr } = getClientOrError();
    if (initErr) return { cafeOrders: [], source: 'Supabase Error', error: initErr };

    try {
      const { data, error } = await client
        .from('cafe_orders')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        return { cafeOrders: [], source: 'Supabase Error', error: error.message };
      }

      return {
        cafeOrders: Array.isArray(data) ? data.map(mapCafeRow) : [],
        source: 'Supabase',
        error: null
      };
    } catch (err) {
      return {
        cafeOrders: [],
        source: 'Supabase Error',
        error: err.message || 'Failed to fetch cafe orders.'
      };
    }
  }

  async function markCafeOrderReady(orderId) {
    const { client, error: initErr } = getClientOrError();
    if (initErr) return { order: null, error: initErr };

    try {
      const { data, error } = await client
        .from('cafe_orders')
        .update({ status: 'Ready', notified: true })
        .eq('order_id', orderId)
        .select()
        .maybeSingle();

      if (error) {
        return { order: null, error: error.message };
      }

      return {
        order: data ? mapCafeRow(data) : null,
        error: null
      };
    } catch (err) {
      return { order: null, error: err.message || 'Failed to mark order ready.' };
    }
  }

  // =========================================================================
  // 4. OWNER DASHBOARD (`garage_bookings` + `cafe_orders`)
  // =========================================================================
  function mapGarageRow(row) {
    const visitNum = Number(row.visit_number ?? 1);
    return {
      recordType: 'service',
      invoiceId: row.invoice_id || '',
      customerName: row.customer_name || '',
      customerMobile: row.mobile_number || '',
      vehicleType: row.vehicle_type || '',
      vehicleModel: row.vehicle_model || '',
      vehicleReg: normalizeRegNumber(row.vehicle_reg_number || ''),
      serviceType: row.service_type || '',
      slot: row.time_slot || '',
      visitNumber: visitNum,
      visitLabel: `${visitNum}${getOrdinalSuffix(visitNum)} Visit`,
      serviceFee: Number(row.amount ?? 0),
      paymentMode: row.payment_mode || 'QR',
      createdAt: row.created_at || new Date().toISOString()
    };
  }

  async function fetchAllBookings() {
    const { client, error: initErr } = getClientOrError();
    if (initErr) {
      return {
        serviceBookings: [],
        cafeOrders: [],
        combined: [],
        source: 'Supabase Error',
        error: initErr
      };
    }

    try {
      const [svcRes, cafeRes] = await Promise.all([
        client.from('garage_bookings').select('*').order('created_at', { ascending: false }),
        client.from('cafe_orders').select('*').order('created_at', { ascending: false })
      ]);

      if (svcRes.error) {
        return {
          serviceBookings: [],
          cafeOrders: [],
          combined: [],
          source: 'Supabase Error',
          error: svcRes.error.message
        };
      }
      if (cafeRes.error) {
        return {
          serviceBookings: [],
          cafeOrders: [],
          combined: [],
          source: 'Supabase Error',
          error: cafeRes.error.message
        };
      }

      const serviceBookings = Array.isArray(svcRes.data) ? svcRes.data.map(mapGarageRow) : [];
      const cafeOrders = Array.isArray(cafeRes.data) ? cafeRes.data.map(mapCafeRow) : [];
      const combined = [...serviceBookings, ...cafeOrders].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      return {
        serviceBookings,
        cafeOrders,
        combined,
        source: 'Supabase',
        error: null
      };
    } catch (err) {
      return {
        serviceBookings: [],
        cafeOrders: [],
        combined: [],
        source: 'Supabase Error',
        error: err.message || 'Failed to fetch dashboard bookings.'
      };
    }
  }

  // =========================================================================
  // 5. REALTIME SUBSCRIPTIONS & BROWSER SESSION HELPERS
  // =========================================================================
  function subscribeRealtime(callbacks) {
    const client = initSupabaseClient();
    if (!client) return () => {};

    if (realtimeChannel) {
      try {
        client.removeChannel(realtimeChannel);
      } catch (_) {}
      realtimeChannel = null;
    }

    const cb = callbacks || {};
    realtimeChannel = client
      .channel('revline-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'garage_bookings' },
        (payload) => {
          if (typeof cb.onGarageChange === 'function') cb.onGarageChange(payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cafe_orders' },
        (payload) => {
          if (typeof cb.onCafeChange === 'function') cb.onCafeChange(payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customers' },
        (payload) => {
          if (typeof cb.onCustomerChange === 'function') cb.onCustomerChange(payload);
        }
      )
      .subscribe();

    return function unsubscribe() {
      if (realtimeChannel) {
        try {
          client.removeChannel(realtimeChannel);
        } catch (_) {}
        realtimeChannel = null;
      }
    };
  }

  function getSavedCustomerSession() {
    return readJsonStorage(STORAGE_KEYS.CUSTOMER_SESSION, null);
  }

  function saveCustomerSession(session) {
    if (!session) {
      global.localStorage.removeItem(STORAGE_KEYS.CUSTOMER_SESSION);
    } else {
      writeJsonStorage(STORAGE_KEYS.CUSTOMER_SESSION, session);
    }
  }

  function getDismissedReadyIds() {
    return readJsonStorage(STORAGE_KEYS.DISMISSED_READY_IDS, []);
  }

  function dismissReadyOrderId(invoiceId) {
    const ids = getDismissedReadyIds();
    if (!ids.includes(invoiceId)) {
      ids.push(invoiceId);
      writeJsonStorage(STORAGE_KEYS.DISMISSED_READY_IDS, ids);
    }
  }

  global.RevlineDataLayer = {
    isSupabaseConfigured,
    normalizeRegNumber,
    normalizeMobile,
    computeVisitPricing,
    checkVehicleVisits,
    saveBooking,
    saveCafeOrder,
    fetchCafeOrders,
    markCafeOrderReady,
    fetchAllBookings,
    subscribeRealtime,
    getSavedCustomerSession,
    saveCustomerSession,
    findRegisteredCustomer,
    registerCustomerProfile,
    getDismissedReadyIds,
    dismissReadyOrderId
  };
})(window);
