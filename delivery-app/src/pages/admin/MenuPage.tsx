import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fromPence, money, toPence } from '@/lib/format';
import type { Category, Product } from '@/lib/types';
import { Field, Modal, PageSpinner, Toggle, useToast } from '@/components/ui';
import { ImageInput } from '@/components/ImageInput';
import { PageHeader } from './AdminLayout';

type Draft = Omit<Product, 'id'> & { id?: string; price: string };

const blank = (category_id: string | null): Draft => ({
  category_id, name: '', description: '', price_pence: 0, price: '', image_url: null,
  is_available: true, is_active: true, is_featured: false, sort_order: 0,
});

export function AdminMenuPage() {
  const toast = useToast();
  const [cats, setCats] = useState<Category[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [newCat, setNewCat] = useState('');
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order'),
      supabase.from('products').select('*').order('sort_order'),
    ]);
    setCats((c.data ?? []) as Category[]);
    setProducts((p.data ?? []) as Product[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok?: string) => {
    const { error } = await p;
    if (error) { toast(error.message, 'error'); return false; }
    if (ok) toast(ok);
    await load();
    return true;
  };

  const save = async () => {
    if (!draft) return;
    const { id, price, ...rest } = draft;
    const row = { ...rest, price_pence: toPence(price) };
    if (!row.name.trim()) return toast('Name is required', 'error');
    const ok = await run(id ? supabase.from('products').update(row).eq('id', id) : supabase.from('products').insert(row), 'Saved');
    if (ok) setDraft(null);
  };

  const moveCat = async (i: number, dir: -1 | 1) => {
    if (!cats) return;
    const a = cats[i], b = cats[i + dir];
    if (!b) return;
    await Promise.all([
      supabase.from('categories').update({ sort_order: i + dir }).eq('id', a.id),
      supabase.from('categories').update({ sort_order: i }).eq('id', b.id),
    ]);
    load();
  };

  if (!cats) return <PageSpinner />;
  const shown = products.filter((p) => !filter || p.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <>
      <PageHeader title="Menu" sub={`${products.length} products in ${cats.length} categories`}>
        <input className="input w-48" placeholder="Search products" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="btn-primary" onClick={() => setDraft(blank(cats[0]?.id ?? null))}><Plus className="h-4 w-4" /> Add product</button>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <section className="card h-fit p-4">
          <h2 className="mb-3 text-sm font-bold">Categories</h2>
          <ul className="space-y-1">
            {cats.map((c, i) => (
              <li key={c.id} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm hover:bg-stone-50">
                <span className={`flex-1 truncate ${c.is_active ? '' : 'text-stone-400 line-through'}`}>{c.name}</span>
                <button className="p-1 text-stone-400 hover:text-stone-700" onClick={() => moveCat(i, -1)} aria-label="Up"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button className="p-1 text-stone-400 hover:text-stone-700" onClick={() => moveCat(i, 1)} aria-label="Down"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button className="p-1 text-stone-400 hover:text-stone-700" onClick={() => {
                  const name = prompt('Rename category', c.name);
                  if (name) run(supabase.from('categories').update({ name }).eq('id', c.id));
                }} aria-label="Rename"><Pencil className="h-3.5 w-3.5" /></button>
                <button className="p-1 text-stone-400 hover:text-stone-700" onClick={() => run(supabase.from('categories').update({ is_active: !c.is_active }).eq('id', c.id))} aria-label="Toggle">
                  {c.is_active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </li>
            ))}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            if (!newCat.trim()) return;
            if (await run(supabase.from('categories').insert({ name: newCat.trim(), sort_order: cats.length }))) setNewCat('');
          }}>
            <input className="input py-2" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <button className="btn-secondary btn-sm">Add</button>
          </form>
        </section>

        <section className="space-y-6">
          {[...cats, { id: null as unknown as string, name: 'Uncategorised' } as Category].map((c) => {
            const list = shown.filter((p) => (p.category_id ?? null) === (c.id ?? null));
            if (!list.length) return null;
            return (
              <div key={c.id ?? 'none'}>
                <h3 className="mb-2 text-sm font-bold text-stone-500">{c.name}</h3>
                <div className="card divide-y">
                  {list.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 p-3">
                      {p.image_url ? <img src={p.image_url} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <div className="h-12 w-12 rounded-lg bg-stone-100" />}
                      <div className="min-w-0 flex-1">
                        <p className={`truncate font-semibold ${p.is_active ? '' : 'text-stone-400 line-through'}`}>{p.name}</p>
                        <p className="text-xs text-stone-500">{money(p.price_pence)}{p.is_featured ? ' · Featured' : ''}</p>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-stone-600">
                        <span className="hidden sm:inline">{p.is_available ? 'In stock' : 'Sold out'}</span>
                        <Toggle label="" checked={p.is_available} onChange={(v) => run(supabase.from('products').update({ is_available: v }).eq('id', p.id), v ? `${p.name} back in stock` : `${p.name} marked sold out`)} />
                      </label>
                      <button className="btn-ghost btn-sm" onClick={() => setDraft({ ...p, price: fromPence(p.price_pence) })}><Pencil className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {products.length === 0 && <p className="py-12 text-center text-sm text-stone-500">No products yet. Add your first one.</p>}
        </section>
      </div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit product' : 'New product'} wide>
        {draft && (
          <div className="space-y-4">
            <div className="flex gap-4">
              <ImageInput value={draft.image_url} onChange={(url) => setDraft({ ...draft, image_url: url })} folder="products" />
              <div className="flex-1 space-y-3">
                <Field label="Name"><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Price (£)"><input className="input" inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} placeholder="8.95" /></Field>
                  <Field label="Category">
                    <select className="input" value={draft.category_id ?? ''} onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })}>
                      <option value="">Uncategorised</option>
                      {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                </div>
              </div>
            </div>
            <Field label="Description"><textarea className="input min-h-[80px]" value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Ingredients, allergens, portion size" /></Field>
            <Field label="Sort order" hint="Lower numbers show first"><input className="input w-24" type="number" value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) })} /></Field>
            <div className="divide-y rounded-xl bg-stone-50 px-4">
              <Toggle label="In stock" hint="Turn off when sold out for the day" checked={draft.is_available} onChange={(v) => setDraft({ ...draft, is_available: v })} />
              <Toggle label="Featured" hint="Shows a Popular badge" checked={draft.is_featured} onChange={(v) => setDraft({ ...draft, is_featured: v })} />
              <Toggle label="Visible on menu" hint="Hide without deleting (keeps order history clean)" checked={draft.is_active} onChange={(v) => setDraft({ ...draft, is_active: v })} />
            </div>
            <div className="flex gap-2 pt-2">
              {draft.id && (
                <button className="btn-ghost text-red-600" onClick={async () => {
                  if (!confirm(`Delete ${draft.name}? Past orders keep their copy of it.`)) return;
                  if (await run(supabase.from('products').delete().eq('id', draft.id!), 'Deleted')) setDraft(null);
                }}><Trash2 className="h-4 w-4" /> Delete</button>
              )}
              <button className="btn-secondary ml-auto" onClick={() => setDraft(null)}>Cancel</button>
              <button className="btn-primary" onClick={save}>Save product</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
