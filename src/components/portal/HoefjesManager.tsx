import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, RefreshCw, ChevronLeft, ChevronRight, Save } from "lucide-react";
import { getHoefjesHistory, findHoefjesMembers, correctHoefjes } from "@/lib/hoefjes.functions";
import { usePortal } from "@/lib/portal-store";
import { usePermissions } from "@/lib/use-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const COPY = {
  nl: { title: "Hoefjes · bezoeklogboek", search: "Zoek een lid", all: "Alle leden", empty: "Nog geen puntenmutaties", error: "Het logboek kon niet worden geladen.", name: "Lid", amount: "Mutatie", balance: "Saldo na mutatie", reason: "Reden", staff: "Medewerker", date: "Datum", correction: "Saldo corrigeren", save: "Correctie opslaan", saved: "Correctie opgeslagen", failed: "Correctie geweigerd. Controleer het saldo en probeer opnieuw.", pending: "Hoefjes opgeslagen; Google Wallet is nog niet bijgewerkt.", previous: "Vorige", next: "Volgende", refresh: "Verversen" },
  fr: { title: "Hoefjes · journal des visites", search: "Chercher un membre", all: "Tous les membres", empty: "Aucun mouvement de points", error: "Le journal n'a pas pu être chargé.", name: "Membre", amount: "Mouvement", balance: "Solde après mouvement", reason: "Motif", staff: "Collaborateur", date: "Date", correction: "Corriger le solde", save: "Enregistrer la correction", saved: "Correction enregistrée", failed: "Correction refusée. Vérifiez le solde et réessayez.", pending: "Hoefjes enregistrés ; Google Wallet n'a pas encore été actualisé.", previous: "Précédent", next: "Suivant", refresh: "Actualiser" },
  en: { title: "Hoefjes · visit ledger", search: "Find a member", all: "All members", empty: "No point transactions yet", error: "The ledger could not be loaded.", name: "Member", amount: "Change", balance: "Balance after change", reason: "Reason", staff: "Staff", date: "Date", correction: "Correct balance", save: "Save correction", saved: "Correction saved", failed: "Correction rejected. Check the balance and try again.", pending: "Hoefjes saved; Google Wallet has not been updated yet.", previous: "Previous", next: "Next", refresh: "Refresh" },
};

export function HoefjesManager() {
  const { lang } = usePortal();
  const c = COPY[lang];
  const { can } = usePermissions();
  const historyFn = useServerFn(getHoefjesHistory);
  const searchFn = useServerFn(findHoefjesMembers);
  const correctionFn = useServerFn(correctHoefjes);
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [member, setMember] = useState<{ id: string; name: string; balance: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const operation = useRef<string | null>(null);
  const history = useQuery({ queryKey: ["hoefjes-history", member?.id, offset], queryFn: () => historyFn({ data: { memberId: member?.id ?? null, offset } }) });
  const results = useQuery({ queryKey: ["hoefjes-members", term], queryFn: () => searchFn({ data: { search: term } }), enabled: term.length >= 2 });
  const correction = useMutation({
    mutationFn: () => {
      if (!member) throw new Error("No member");
      operation.current ??= crypto.randomUUID();
      return correctionFn({ data: { memberId: member.id, amount: Number(amount), reason: reason.trim(), operationId: operation.current } });
    },
    onSuccess: (result) => {
      operation.current = null;
      setMember((m) => m ? { ...m, balance: result.balance } : null);
      setAmount(""); setReason("");
      void qc.invalidateQueries({ queryKey: ["hoefjes-history"] });
      void qc.invalidateQueries({ queryKey: ["hoefjes-members"] });
    },
  });
  return <section className="space-y-5 border-t border-border pt-8">
    <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">{c.title}</h2><Button size="icon" variant="outline" aria-label={c.refresh} onClick={() => void history.refetch()} disabled={history.isFetching}><RefreshCw className="size-4" /></Button></div>
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(search.trim()); }}>
      <Input aria-label={c.search} placeholder={c.search} value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
      <Button type="submit" variant="outline" disabled={search.trim().length < 2}><Search className="size-4" />{c.search}</Button>
      {member && <Button variant="ghost" type="button" onClick={() => { setMember(null); setOffset(0); correction.reset(); }}>{c.all}</Button>}
    </form>
    {results.isError && <p role="alert" className="text-sm text-destructive">{c.error}</p>}
    {results.data && <div className="flex flex-wrap gap-2">{results.data.map((m) => <Button key={m.id} variant={member?.id === m.id ? "default" : "outline"} onClick={() => { setMember(m); setOffset(0); operation.current = null; correction.reset(); }}>{m.name} · {m.balance}</Button>)}</div>}
    {history.isError ? <p role="alert" className="text-destructive">{c.error}</p> : history.isPending ? <RefreshCw aria-label={c.refresh} className="size-4 animate-spin" /> : <>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-border text-xs text-muted-foreground"><tr>{[c.date, c.name, c.amount, c.balance, c.reason, c.staff].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{history.data.rows.map((r) => <tr key={r.id} className="border-b border-border"><td className="whitespace-nowrap p-3">{new Date(r.created_at).toLocaleString(lang, { timeZone: "Europe/Brussels" })}</td><td className="p-3">{r.name ?? r.user_id.slice(0,8)}</td><td className="p-3 font-mono">{r.amount > 0 ? "+" : ""}{r.amount}</td><td className="p-3 font-mono">{r.balance_after ?? "—"}</td><td className="max-w-xs break-words p-3">{r.reason}</td><td className="p-3">{r.staff_email ?? "—"}</td></tr>)}</tbody></table></div>
      {!history.data.rows.length && <p className="text-muted-foreground">{c.empty}</p>}
      <div className="flex justify-end gap-2"><Button variant="outline" size="icon" aria-label={c.previous} disabled={offset === 0} onClick={() => setOffset((n) => Math.max(0,n-50))}><ChevronLeft className="size-4" /></Button><Button variant="outline" size="icon" aria-label={c.next} disabled={!history.data.hasMore} onClick={() => setOffset((n) => n+50)}><ChevronRight className="size-4" /></Button></div>
    </>}
    {member && can("manage_rights") && <form className="max-w-xl space-y-3" onSubmit={(e) => { e.preventDefault(); correction.mutate(); }}>
      <h3 className="font-semibold">{c.correction} · {member.name} · {member.balance}</h3>
      <Label htmlFor="hoefjes-amount">{c.amount}</Label><Input id="hoefjes-amount" type="number" min={-1000} max={1000} step={1} value={amount} disabled={correction.isPending} onChange={(e) => { setAmount(e.target.value); operation.current = null; correction.reset(); }} required />
      <Label htmlFor="hoefjes-reason">{c.reason}</Label><Textarea id="hoefjes-reason" value={reason} minLength={5} maxLength={500} disabled={correction.isPending} onChange={(e) => { setReason(e.target.value); operation.current = null; correction.reset(); }} required />
      <Button type="submit" disabled={correction.isPending || !Number.isInteger(Number(amount)) || Number(amount) === 0 || reason.trim().length < 5}><Save className="size-4" />{c.save}</Button>
      {correction.isError && <p role="alert" className="text-destructive">{c.failed}</p>}
      {correction.isSuccess && <p role="status" className="text-sm">{correction.data.walletSync === "unavailable" ? c.pending : c.saved}</p>}
    </form>}
  </section>;
}
