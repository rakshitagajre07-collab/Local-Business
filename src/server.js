const AREAS = {
  "AECS Layout": ["560037",12.964,77.713], "Basavanagudi": ["560004",12.942,77.575], "HSR Layout": ["560102",12.912,77.645],
  "Indiranagar": ["560038",12.978,77.641], "Jayanagar": ["560041",12.925,77.584], "Koramangala": ["560034",12.935,77.624],
  "Malleshwaram": ["560003",13.003,77.571], "Whitefield": ["560066",12.970,77.750], "Yelahanka": ["560064",13.101,77.596],
  "Hebbal": ["560024",13.036,77.597], "Rajajinagar": ["560010",12.991,77.555], "Marathahalli": ["560037",12.956,77.701]
};
const CATS = ["Grocery","Bakery","Tailor","Pharmacy","Mobile repair","Vegetables","Salon","Stationery","Hardware","Florist","Dairy","Laundry","Electrical","Footwear","Tiffin"];

const samples = Object.entries(AREAS).flatMap(([area,[,lat,lng]], i) => [0,1,2].map(j => {
  const category = CATS[(i*3+j) % CATS.length];
  return { id:`s${i}-${j}`, name:`${area} ${category}`, category, area, lat:lat+j*.003, lng:lng+j*.002,
    products:category, phone:"", status:"approved", sample:true };
}));

const json = (data, status=200) => Response.json(data, { status });
const fail = (msg, status=400) => json({ error: msg }, status);
const text = (v, max=80) => String(v ?? "").trim().slice(0, max);
const all = async (env, prefix) => {
  const out = []; let cursor;
  do {
    const page = await env.DB.list({ prefix, cursor });
    out.push(...await Promise.all(page.keys.map(k => env.DB.get(k.name, "json"))));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out.filter(Boolean);
};
const km = (a,b,c,d) => {
  const r = Math.PI/180, h = Math.sin((c-a)*r/2)**2 + Math.cos(a*r)*Math.cos(c*r)*Math.sin((d-b)*r/2)**2;
  return 12742 * Math.asin(Math.sqrt(h));
};

async function api(req, env, url) {
  const path = url.pathname, q = url.searchParams, post = req.method === "POST";
  const body = post ? await req.json().catch(() => null) : null;
  if (post && !body) return fail("Send a JSON body.");
  const admin = env.ADMIN_KEY && req.headers.get("x-admin-key") === env.ADMIN_KEY;

  if (path === "/api/meta") return json({ areas: Object.keys(AREAS), categories: CATS });

  if (path === "/api/vendors" && !post) {
    let list = [...samples, ...(await all(env, "vendor:")).filter(v => v.status === "approved")];
    const term = text(q.get("q")).toLowerCase(), cat = q.get("category"), place = text(q.get("place")).toLowerCase();
    if (term) list = list.filter(v => `${v.name} ${v.category} ${v.products}`.toLowerCase().includes(term));
    if (cat) list = list.filter(v => v.category === cat);
    let lat = parseFloat(q.get("lat")), lng = parseFloat(q.get("lng"));
    if (place) {
      const hit = Object.entries(AREAS).find(([n,[pin]]) => n.toLowerCase().includes(place) || pin === place);
      if (!hit) return json([]);
      [, lat, lng] = hit[1];
    }
    if (Number.isFinite(lat) && Number.isFinite(lng))
      list = list.map(v => ({ ...v, distance: km(lat,lng,v.lat,v.lng) }))
        .filter(v => v.distance <= 5).sort((a,b) => a.distance - b.distance);
    return json(list);
  }

  if (path === "/api/vendors") {
    const name = text(body.name), phone = text(body.phone, 15), { area, category } = body;
    if (!name || !/^\+?\d{10,13}$/.test(phone) || !Object.hasOwn(AREAS, area) || !CATS.includes(category))
      return fail("Add a shop name, a 10 to 13 digit phone number, an area and a category.");
    const id = crypto.randomUUID(), [, lat, lng] = AREAS[area];
    await env.DB.put(`vendor:${id}`, JSON.stringify({ id, name, phone, area, category, lat, lng,
      products: text(body.products, 200), status: "pending" }));
    return json({ id, status: "pending" }, 201);
  }

  if (path === "/api/admin/pending") return admin ? json((await all(env,"vendor:")).filter(v => v.status === "pending")) : fail("Wrong admin key.", 401);

  if (path === "/api/admin/review" && post) {
    if (!admin) return fail("Wrong admin key.", 401);
    const v = await env.DB.get(`vendor:${body.id}`, "json");
    if (!v) return fail("Listing not found.", 404);
    v.status = body.approve === true ? "approved" : "rejected";
    await env.DB.put(`vendor:${v.id}`, JSON.stringify(v));
    return json(v);
  }

  // Order ids are random and act as the customer's receipt
  if (path === "/api/orders" && post) {
    const vendor = samples.find(v => v.id === body.vendorId) ?? await env.DB.get(`vendor:${body.vendorId}`, "json");
    const item = text(body.item, 200);
    if (vendor?.status !== "approved" || !item) return fail("Choose a shop and say what you need.");
    const order = { id: crypto.randomUUID(), vendor: vendor.name, item, status: "requested", at: new Date().toISOString() };
    await env.DB.put(`order:${order.id}`, JSON.stringify(order));
    return json(order, 201);
  }
  if (path === "/api/orders") {
    const ids = (q.get("ids") || "").split(",").filter(Boolean).slice(0, 20);
    return json((await Promise.all(ids.map(id => env.DB.get(`order:${id}`, "json")))).filter(Boolean));
  }
  return fail("Not found.", 404);
}

export default {
  fetch(req, env) {
    const url = new URL(req.url);
    return url.pathname.startsWith("/api/") ? api(req, env, url) : env.ASSETS.fetch(req);
  }
};
