// supabaseClient.js
const SUPABASE_URL = "https://vguossdmvvphyyejvpbu.supabase.co";
const SUPABASE_KEY = "sb_publishable_tCAMj07J6b4i5hqppcNMkA_L8xdjcXP"; // <-- Pon tu clave pública (sb_publishable_...)

window.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);