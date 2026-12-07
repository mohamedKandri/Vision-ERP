import { Archive, ChefHat, Clock, Lock, Percent, Printer, Receipt, Save, Search, ShoppingCart, Star, Store, Boxes } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Modal } from "../components/ui";
import { Button, Card, inputCls, Select, TextInput, useToast } from "../components/ui";
import { errorText, LANG_NAMES, useT, type Key } from "../i18n";
import { formatMoney, parseMoney } from "../lib/money";
import { rpc, type Lang, type Settings, type TaxRow } from "../lib/rpc";

type FieldDef =
  | { key: string; type: "text" | "textarea" }
  | { key: string; type: "int"; min?: number; max?: number }
  | { key: string; type: "bool" }
  | { key: string; type: "money" }
  | { key: string; type: "percent" }
  | { key: string; type: "enum"; options: { value: string; label: Key | string }[] }
  | { key: string; type: "tax" }
  | { key: string; type: "logo" }
  | { key: string; type: "lang" }
  | { key: string; type: "time" };

type SectionId = "shop" | "receipt" | "taxes" | "order_types" | "printing" | "stock" | "happy_hour" | "kitchen" | "loyalty" | "security" | "backup";

/** Settings grouped by what they are about. A section may have several titled groups. */
const SECTIONS: { id: SectionId; title: Key; hint: Key; icon: ReactNode; desc?: Key; preview?: boolean; groups: { title?: Key; fields: FieldDef[] }[] }[] = [
  {
    id: "shop", title: "section_shop", hint: "set_hint_shop", icon: <Store />, desc: "set_desc_shop", preview: true,
    groups: [
      { title: "set_identity", fields: [{ key: "shop_name", type: "text" }, { key: "shop_address", type: "textarea" }, { key: "shop_phone", type: "text" }, { key: "shop_logo", type: "logo" }] },
      { title: "set_legal", fields: [{ key: "shop_ice", type: "text" }, { key: "shop_if", type: "text" }, { key: "shop_rc", type: "text" }, { key: "shop_patente", type: "text" }] },
      { title: "set_language", fields: [{ key: "default_language", type: "lang" }] },
    ],
  },
  {
    id: "receipt", title: "section_receipt", hint: "set_hint_receipt", icon: <Receipt />, preview: true,
    groups: [{ fields: [{ key: "receipt_header", type: "textarea" }, { key: "receipt_footer", type: "textarea" }, { key: "receipt_show_qr", type: "bool" }] }],
  },
  {
    id: "taxes", title: "section_taxes", hint: "set_hint_taxes", icon: <Percent />,
    groups: [{ fields: [
      { key: "default_tax_id", type: "tax" },
      { key: "tax_rounding", type: "enum", options: [{ value: "per_line", label: "rounding_per_line" }, { value: "global", label: "rounding_global" }] },
      { key: "discount_pin_threshold_bp", type: "percent" },
    ] }],
  },
  {
    id: "order_types", title: "section_order_types", hint: "set_hint_order_types", icon: <ShoppingCart />,
    groups: [{ fields: [{ key: "order_type_dine_in", type: "bool" }, { key: "order_type_takeaway", type: "bool" }, { key: "order_type_delivery", type: "bool" }, { key: "delivery_fee_cents", type: "money" }] }],
  },
  {
    id: "printing", title: "section_printing", hint: "set_hint_printing", icon: <Printer />,
    groups: [{ fields: [{ key: "print_kitchen_tickets", type: "bool" }, { key: "auto_print_receipt", type: "bool" }, { key: "drawer_on_cash", type: "bool" }] }],
  },
  {
    id: "stock", title: "section_stock", hint: "set_hint_stock", icon: <Boxes />,
    groups: [{ fields: [{ key: "stock_restore_on_void", type: "bool" }, { key: "stock_restore_on_refund", type: "bool" }, { key: "auto_86_on_stockout", type: "bool" }] }],
  },
  {
    id: "happy_hour", title: "section_happy_hour", hint: "set_hint_happy_hour", icon: <Clock />,
    groups: [{ fields: [{ key: "happy_hour_enabled", type: "bool" }, { key: "happy_hour_start_min", type: "time" }, { key: "happy_hour_end_min", type: "time" }] }],
  },
  {
    id: "kitchen", title: "section_kitchen", hint: "set_hint_kitchen", icon: <ChefHat />,
    groups: [{ fields: [{ key: "kds_warn_minutes", type: "int", min: 1, max: 120 }, { key: "kds_late_minutes", type: "int", min: 1, max: 240 }] }],
  },
  {
    id: "loyalty", title: "section_loyalty", hint: "set_hint_loyalty", icon: <Star />,
    groups: [{ fields: [
      { key: "loyalty_mode", type: "enum", options: [{ value: "none", label: "loyalty_none" }, { value: "stamps", label: "loyalty_stamps" }, { value: "points", label: "loyalty_points" }] },
      { key: "loyalty_stamps_needed", type: "int", min: 2, max: 100 },
      { key: "loyalty_points_per_mad", type: "int", min: 0, max: 100 },
      { key: "loyalty_point_value_cents", type: "money" },
    ] }],
  },
  {
    id: "security", title: "section_security", hint: "set_hint_security", icon: <Lock />,
    groups: [{ fields: [{ key: "auto_lock_minutes", type: "int", min: 0, max: 240 }] }],
  },
  {
    id: "backup", title: "section_backup", hint: "set_hint_backup", icon: <Archive />,
    groups: [{ fields: [{ key: "backup_daily", type: "bool" }, { key: "backup_keep_days", type: "int", min: 1, max: 365 }] }],
  },
];

const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function MoneyInput({ cents, onChange, lang, id }: { cents: number; onChange: (c: number) => void; lang: Lang; id: string }) {
  const [text, setText] = useState((cents / 100).toFixed(2));
  useEffect(() => setText((cents / 100).toFixed(2)), [cents]);
  const parsed = parseMoney(text);
  return (
    <TextInput
      id={id}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => (parsed !== null && parsed >= 0 ? onChange(parsed) : setText((cents / 100).toFixed(2)))}
      title={formatMoney(cents, lang)}
    />
  );
}

function Switch({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-11 items-center">
      <span className={`relative h-6 w-11 shrink-0 rounded-full border transition ${checked ? "border-transparent bg-brand" : "border-[var(--input-bottom)]"}`}>
        <span className={`absolute top-[3px] h-4 w-4 rounded-full transition-all ${checked ? "start-[22px] bg-white" : "start-[3px] bg-[var(--input-bottom)]"}`} />
      </span>
    </button>
  );
}

export function SettingsScreen({ canEdit, onSaved }: { canEdit: boolean; onSaved: (s: Settings) => void }) {
  const t = useT();
  const toast = useToast();
  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings>({});
  const [taxes, setTaxes] = useState<TaxRow[]>([]);
  const [section, setSection] = useState<SectionId>("shop");
  const [q, setQ] = useState("");

  useEffect(() => {
    rpc<Settings>("settings.get").then((s) => {
      setSaved(s);
      setDraft(s);
    }, (e) => toast.error(errorText(t.lang, e)));
    rpc<TaxRow[]>("taxes.list").then(setTaxes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!saved) return <p className="muted p-6">{t("loading")}</p>;

  const set = (k: string, v: string | number | boolean) => setDraft((d) => ({ ...d, [k]: v }));
  const changed = Object.fromEntries(Object.entries(draft).filter(([k, v]) => saved[k] !== v));
  const nChanged = Object.keys(changed).length;
  const isChanged = (k: string) => k in changed;

  const save = async () => {
    try {
      const s = await rpc<Settings>("settings.set", changed);
      setSaved(s);
      setDraft(s);
      onSaved(s);
      toast.ok(t("saved"));
    } catch (e) {
      toast.error(errorText(t.lang, e));
    }
  };

  const label = (k: string) => t(k as Key);
  const help = (k: string) => {
    const h = t(`help_${k}` as Key);
    return h === `help_${k}` ? "" : h;
  };

  const control = (f: FieldDef): ReactNode => {
    const v = draft[f.key];
    const id = `set-${f.key}`;
    switch (f.type) {
      case "bool":
        return <Switch id={id} checked={Boolean(v)} onChange={(b) => set(f.key, b)} />;
      case "text":
        return <TextInput id={id} value={String(v ?? "")} onChange={(e) => set(f.key, e.target.value)} />;
      case "textarea":
        return <textarea id={id} className={`${inputCls} min-h-20 p-3`} value={String(v ?? "")} onChange={(e) => set(f.key, e.target.value)} />;
      case "int":
        return <TextInput id={id} type="number" inputMode="numeric" min={f.min} max={f.max} value={Number(v ?? 0)} onChange={(e) => set(f.key, Math.trunc(Number(e.target.value) || 0))} />;
      case "percent":
        return <TextInput id={id} type="number" inputMode="decimal" min={0} max={100} step={0.5} value={Number(v ?? 0) / 100} onChange={(e) => set(f.key, Math.round((Number(e.target.value) || 0) * 100))} />;
      case "money":
        return <MoneyInput id={id} cents={Number(v ?? 0)} onChange={(c) => set(f.key, c)} lang={t.lang} />;
      case "enum":
        return <Select<string> value={String(v)} onChange={(x) => set(f.key, x)} options={f.options.map((o) => ({ value: o.value, label: !o.label.includes("_") ? o.label : t(o.label as Key) }))} />;
      case "tax":
        return <Select<number> value={Number(v)} onChange={(x) => set(f.key, x)} options={taxes.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }))} />;
      case "lang":
        return (
          <div role="group" aria-label={label(f.key)} className="flex overflow-hidden rounded-md border line-strong">
            {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={v === l} onClick={() => set(f.key, l)}
                className={`min-h-11 flex-1 border-e line font-semibold last:border-e-0 ${v === l ? "sel text-brand shadow-[inset_0_-3px_0_var(--color-brand)]" : "hov"}`}>
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
        );
      case "time": {
        const m = Number(v ?? 0);
        const hhmm = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        return (
          <TextInput id={id} type="time" dir="ltr" value={hhmm}
            onChange={(e) => {
              const [h, mi] = e.target.value.split(":").map(Number);
              if (Number.isFinite(h) && Number.isFinite(mi)) set(f.key, h * 60 + mi);
            }} />
        );
      }
      case "logo":
        return (
          <div className="flex flex-wrap items-center gap-3">
            {v ? <img src={String(v)} alt="" className="h-16 w-16 rounded-md bg-white object-contain" /> : <span className="muted flex h-16 w-16 items-center justify-center rounded-md border border-dashed line-strong text-xs">—</span>}
            <label className="hov flex min-h-11 cursor-pointer items-center rounded-md border line-strong px-4 font-semibold">
              {t("choose_image")}
              <input type="file" accept="image/png,image/jpeg" className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) shrinkImage(file, 384).then((url) => set(f.key, url));
                }} />
            </label>
            {v ? <Button variant="plain" onClick={() => set(f.key, "")}>{t("remove")}</Button> : null}
          </div>
        );
    }
  };

  // One setting: name and explanation on one side, the control on the other (stacked on a phone).
  const row = (f: FieldDef) => {
    const ch = isChanged(f.key);
    const h = help(f.key);
    const labelled = !["enum", "tax", "lang", "logo"].includes(f.type);
    return (
      <div key={f.key} data-setting={f.key} className={`flex flex-wrap items-center gap-x-6 gap-y-2 border-b line px-4 py-3 last:border-b-0 sm:px-5 ${ch ? "bg-amber-400/10" : ""}`}>
        <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
          {labelled ? <label htmlFor={`set-${f.key}`} className="font-semibold">{label(f.key)}{ch && <Badge t={t("set_changed")} />}</label>
            : <span className="font-semibold">{label(f.key)}{ch && <Badge t={t("set_changed")} />}</span>}
          {h && <span className="muted text-xs">{h}</span>}
        </div>
        <div className={`min-w-0 ${f.type === "bool" ? "flex flex-[0_0_auto] justify-end" : "flex-[1_1_300px]"}`}>{control(f)}</div>
      </div>
    );
  };

  const query = norm(q.trim());
  const matches = query
    ? SECTIONS.map((sec) => ({ sec, fields: sec.groups.flatMap((g) => g.fields).filter((f) => norm(`${label(f.key)} ${help(f.key)} ${t(sec.title)}`).includes(query)) })).filter((x) => x.fields.length)
    : [];
  const cur = SECTIONS.find((x) => x.id === section)!;

  return (
    <div className="flex min-h-full flex-col">
      <div role="toolbar" aria-label={t("save")} className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b line bg-[var(--panel)] px-4 py-2">
        {canEdit ? (
          <>
            <Button variant="primary" className="!min-h-10" disabled={!nChanged} onClick={save}><Save className="me-1.5 inline h-4 w-4" />{t("save")}</Button>
            <Button className="!min-h-10" disabled={!nChanged} onClick={() => setDraft(saved)}>{t("set_discard")}</Button>
            {nChanged > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-[#fff4ce] px-3 py-1 text-[13px] font-semibold text-[#835b00] dark:bg-amber-500/15 dark:text-amber-300" data-testid="set-dirty">
                <span className="h-2 w-2 rounded-full bg-[#c19c00]" />{t("set_n_changes", { n: nChanged })}
              </span>
            )}
          </>
        ) : (
          <span className="muted text-[13px]">{t("set_read_only")}</span>
        )}
        <span className="flex-1" />
        <div className="relative w-72 max-w-full">
          <Search className="muted pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("set_search")} aria-label={t("set_search")}
            className="h-10 w-full rounded-md border line-strong border-b-[var(--input-bottom)] bg-[var(--panel)] ps-8 pe-2 outline-none focus:border-b-brand" />
        </div>
      </div>

      <div className="flex flex-1 flex-col md:flex-row">
        {/* Sections: a column on a PC or tablet, a scrolling row of tabs on a phone. */}
        <nav aria-label={t("nav_settings")} className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b line bg-[var(--panel-2)] p-1.5 md:w-64 md:flex-col md:overflow-visible md:border-b-0 md:border-e md:py-2.5">
          {SECTIONS.map((sec) => {
            const on = !query && section === sec.id;
            const dirtyHere = sec.groups.some((g) => g.fields.some((f) => isChanged(f.key)));
            return (
              <button key={sec.id} onClick={() => { setSection(sec.id); setQ(""); }} aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-md px-3 py-2 text-start [&>svg]:h-[18px] [&>svg]:w-[18px] [&>svg]:shrink-0 ${on ? "sel sel-mark" : "hov"}`}>
                {sec.icon}
                <span className="flex min-w-0 flex-col">
                  <span className={`whitespace-nowrap ${on ? "font-semibold" : ""}`}>{t(sec.title)}{dirtyHere && <span className="ms-1.5 inline-block h-2 w-2 rounded-full bg-[#c19c00] align-middle" aria-label={t("set_changed")} />}</span>
                  <span className="muted hidden truncate text-xs md:block">{t(sec.hint)}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-5 p-4 sm:p-5">
          <fieldset disabled={!canEdit} className="flex min-w-0 flex-[999_1_480px] flex-col gap-4">
            {query ? (
              matches.length === 0 ? <p className="muted">{t("set_no_match")}</p> : matches.map(({ sec, fields }) => (
                <section key={sec.id} className="card rounded-2xl">
                  <h2 className="border-b line px-5 py-3 text-base font-semibold">{t(sec.title)}</h2>
                  {fields.map(row)}
                </section>
              ))
            ) : (
              <>
                <div>
                  <h1 className="text-2xl font-semibold">{t(cur.title)}</h1>
                  {cur.desc && <p className="muted mt-1">{t(cur.desc)}</p>}
                </div>
                {cur.groups.map((g, i) => (
                  <section key={i} className="card rounded-2xl">
                    {g.title && <h2 className="border-b line px-5 py-3 text-base font-semibold">{t(g.title)}</h2>}
                    {g.fields.map(row)}
                  </section>
                ))}
              </>
            )}
          </fieldset>
          {!query && cur.id === "backup" && canEdit && <div className="w-full"><BackupCard /></div>}
          {!query && cur.preview && <ReceiptPreview s={draft} changed={isChanged} />}
        </div>
      </div>
      {toast.node}
    </div>
  );
}

function Badge({ t }: { t: string }) {
  return <span className="ms-2 rounded-full bg-[#fff4ce] px-1.5 py-px align-middle text-[11px] font-bold text-[#835b00] dark:bg-amber-500/15 dark:text-amber-300">{t}</span>;
}

/** What the top and bottom of a receipt will look like with the settings being edited. */
function ReceiptPreview({ s, changed }: { s: Settings; changed: (k: string) => boolean }) {
  const t = useT();
  const hl = (k: string) => (changed(k) ? "bg-amber-300/40" : "");
  const lines = (v: unknown) => String(v ?? "").split("\n").filter((x) => x.trim());
  const ids = [["shop_ice", "ICE"], ["shop_if", "IF"], ["shop_rc", "RC"], ["shop_patente", "Patente"]].filter(([k]) => String(s[k] ?? "").trim());
  const m = (c: number) => formatMoney(c, t.lang);
  return (
    <aside aria-label={t("set_preview")} className="w-full flex-[1_1_260px] md:sticky md:top-16 md:max-w-[320px]" data-testid="set-preview">
      <div className="muted mb-2 text-xs font-bold">{t("set_preview")} · {t("set_preview_live")}</div>
      <div className="rounded bg-white p-4 font-mono text-[12px] leading-relaxed text-black shadow-lg" dir={s.default_language === "ar" ? "rtl" : "ltr"}>
        {s.shop_logo ? <img src={String(s.shop_logo)} alt="" className={`mx-auto mb-1 h-12 object-contain grayscale ${hl("shop_logo")}`} /> : null}
        <div className={`text-center text-[15px] font-bold ${hl("shop_name")}`}>{String(s.shop_name ?? "")}</div>
        {lines(s.shop_address).map((l, i) => <div key={i} className={`text-center ${hl("shop_address")}`}>{l}</div>)}
        {String(s.shop_phone ?? "").trim() && <div className={`text-center ${hl("shop_phone")}`} dir="ltr">{String(s.shop_phone)}</div>}
        {ids.map(([k, name]) => <div key={k} className={`text-center ${hl(k)}`}>{name} : {String(s[k])}</div>)}
        {lines(s.receipt_header).map((l, i) => <div key={i} className={`text-center ${hl("receipt_header")}`}>{l}</div>)}
        <div className="my-2 border-t border-dashed border-stone-500" />
        <div className="flex justify-between"><span>2 × {t("set_preview_item")}</span><span dir="ltr">{m(10000)}</span></div>
        <div className="flex justify-between"><span>1 × {t("set_preview_item")}</span><span dir="ltr">{m(1200)}</span></div>
        <div className="my-2 border-t border-dashed border-stone-500" />
        <div className="flex justify-between text-[14px] font-bold"><span>TOTAL</span><span dir="ltr">{m(11200)}</span></div>
        {lines(s.receipt_footer).map((l, i) => <div key={i} className={`mt-1 text-center ${hl("receipt_footer")}`}>{l}</div>)}
        {s.receipt_show_qr ? <div className={`mx-auto mt-2 h-16 w-16 border-4 border-double border-black ${hl("receipt_show_qr")}`} aria-label="QR" /> : null}
      </div>
      <p className="muted mt-2 text-xs">{t("set_preview_hint")}</p>
    </aside>
  );
}

/** (moved) */
async function shrinkImage(file: File, max: number): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

// ---------------------------------------------------------------- backups (Phase 9)

interface BackupItem { name: string; kind: string; size: number; modified: number; location: "backups" | "downloads" }

/** Back up now, copy a backup to Downloads, restore (owner). Lives on the Host. */
function BackupCard() {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<{ items: BackupItem[]; dir: string; import_dir: string | null } | null>(null);
  const [owner, setOwner] = useState(false);
  const [confirm, setConfirm] = useState<BackupItem | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => rpc<typeof data>("backup.list").then(setData, (e) => toast.error(errorText(t.lang, e))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t.lang]);
  useEffect(() => void load(), [load]);
  useEffect(() => void rpc<{ role: string }>("auth.me").then((u) => setOwner(u.role === "owner"), () => {}), []);
  const fmt = new Intl.DateTimeFormat(`${t.lang === "ar" ? "ar-MA" : t.lang === "en" ? "en-GB" : "fr-FR"}-u-nu-latn`, { dateStyle: "short", timeStyle: "short" });
  const size = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const run = async (f: () => Promise<string>) => {
    setBusy(true);
    try {
      toast.ok(await f());
      await load();
    } catch (e) {
      toast.error(errorText(t.lang, e));
    } finally {
      setBusy(false);
    }
  };
  const restore = async (b: BackupItem) => {
    setBusy(true);
    try {
      await rpc("backup.restore", { name: b.name, location: b.location });
      window.location.reload(); // everyone logs in again on the restored data
    } catch (e) {
      setBusy(false);
      setConfirm(null);
      toast.error(errorText(t.lang, e));
    }
  };
  return (
    <div className="mt-4">
      <Card title={t("bk_title")} actions={
        <Button variant="primary" disabled={busy} onClick={() => run(async () => t("bk_done", { n: (await rpc<{ name: string }>("backup.create")).name }))}>{t("bk_now")}</Button>
      }>
        <p className="muted mb-3 text-sm">{t("bk_hint")}</p>
        {data && <p className="muted mb-3 break-all text-xs" dir="ltr">{data.dir}{data.import_dir ? ` · ${data.import_dir}` : ""}</p>}
        {!data ? <p className="muted">{t("loading")}</p> : data.items.length === 0 ? <p className="muted">{t("bk_none")}</p> : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <tbody>
                {data.items.map((b) => (
                  <tr key={`${b.location}/${b.name}`} className="border-t line">
                    <td className="py-2 pe-3">
                      <div className="font-medium">{t(`bk_kind_${b.kind.replace("-", "_")}` as Key)}{b.location === "downloads" ? ` · ${t("bk_in_downloads")}` : ""}</div>
                      <div className="muted break-all text-xs" dir="ltr">{b.name}</div>
                    </td>
                    <td className="num pe-3 whitespace-nowrap">{fmt.format(new Date(b.modified * 1000))}</td>
                    <td className="num muted pe-3 text-end">{size(b.size)}</td>
                    <td className="text-end whitespace-nowrap">
                      {b.location === "backups" && (
                        <Button className="!min-h-10" disabled={busy} onClick={() => run(async () => t("rp_saved", { p: (await rpc<{ path: string }>("backup.copy_out", { name: b.name })).path }))}>{t("bk_copy")}</Button>
                      )}
                      {owner && <Button className="!min-h-10 ms-2" variant="danger" disabled={busy} onClick={() => setConfirm(b)}>{t("bk_restore")}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {confirm && (
        <Modal onClose={() => !busy && setConfirm(null)}>
          <h2 className="mb-2 text-xl font-bold">{t("bk_restore")}</h2>
          <p className="mb-2">{t("bk_restore_warn", { d: fmt.format(new Date(confirm.modified * 1000)) })}</p>
          <p className="muted mb-4 text-sm">{t("bk_restore_safety")}</p>
          <div className="flex justify-end gap-2">
            <Button disabled={busy} onClick={() => setConfirm(null)}>{t("cancel")}</Button>
            <Button variant="danger" disabled={busy} onClick={() => restore(confirm)}>{t("bk_restore_confirm")}</Button>
          </div>
        </Modal>
      )}
      {toast.node}
    </div>
  );
}
