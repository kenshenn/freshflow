import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { formatDate, formatCurrency } from '@/lib/utils'

export default async function PurchaseOrderPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  const { data: po } = await supabase
    .from('purchase_orders')
    .select(`
      id,
      po_number,
      order_date,
      expected_date,
      status,
      notes,
      supplier:suppliers ( name, phone, email, address, city, state ),
      warehouse:warehouses ( name ),
      lines:po_line_items (
        id,
        ordered_qty,
        unit_cost,
        sort_order,
        product:products ( name, unit_of_measure )
      )
    `)
    .eq('id', id)
    .single()

  if (!po) return notFound()

  const { data: org } = await supabase
    .from('organizations')
    .select('name, tin_number, address, city, postcode, state, phone, email')
    .limit(1)
    .single()

  const supplier = po.supplier as {
    name: string
    phone: string | null
    email: string | null
    address: string | null
    city: string | null
    state: string | null
  } | null

  const warehouse = po.warehouse as { name: string } | null

  type POLine = {
    id: string
    ordered_qty: number
    unit_cost: number | null
    sort_order: number
    product: { name: string; unit_of_measure: string } | null
  }

  const sortedLines = [...((po.lines ?? []) as POLine[])].sort(
    (a, b) => a.sort_order - b.sort_order,
  )

  const subtotal = sortedLines.reduce(
    (sum, line) => sum + line.ordered_qty * (line.unit_cost ?? 0),
    0,
  )

  const orgAddress = org
    ? [org.address, org.city, org.postcode, org.state].filter(Boolean).join(', ')
    : null

  const supplierAddress = [supplier?.address, supplier?.city, supplier?.state]
    .filter(Boolean)
    .join(', ')

  return (
    <div
      style={{
        fontFamily: 'sans-serif',
        fontSize: '12px',
        maxWidth: '794px',
        margin: '0 auto',
        padding: '40px',
        color: '#111',
      }}
    >
      <style>{`
        @media print {
          @page { size: A4; margin: 15mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '32px' }}>
        <div>
          <div style={{ fontSize: '20px', fontWeight: 700, marginBottom: '4px' }}>
            {org?.name ?? 'FreshFlow'}
          </div>
          {org?.tin_number && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>
              TIN: {org.tin_number}
            </div>
          )}
          {orgAddress && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>{orgAddress}</div>
          )}
          {org?.phone && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>{org.phone}</div>
          )}
          {org?.email && (
            <div style={{ color: '#555', fontSize: '11px' }}>{org.email}</div>
          )}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '14px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px', color: '#333' }}>
            Purchase Order
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700, fontFamily: 'monospace', marginBottom: '4px' }}>
            {po.po_number}
          </div>
          <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>
            Date: {formatDate(po.order_date)}
          </div>
          {po.expected_date && (
            <div style={{ color: '#555', fontSize: '11px' }}>
              Expected: {formatDate(po.expected_date)}
            </div>
          )}
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid #ddd', marginBottom: '24px' }} />

      {/* Supplier / Deliver-to */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px', marginBottom: '28px' }}>
        <div>
          <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#888', marginBottom: '6px' }}>
            Supplier
          </div>
          <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '3px' }}>
            {supplier?.name ?? '—'}
          </div>
          {supplierAddress && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>{supplierAddress}</div>
          )}
          {supplier?.phone && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>{supplier.phone}</div>
          )}
          {supplier?.email && (
            <div style={{ color: '#555', fontSize: '11px' }}>{supplier.email}</div>
          )}
        </div>
        <div>
          <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#888', marginBottom: '6px' }}>
            Deliver To
          </div>
          <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '3px' }}>
            {org?.name ?? '—'}
          </div>
          {warehouse?.name && (
            <div style={{ color: '#555', fontSize: '11px' }}>{warehouse.name}</div>
          )}
        </div>
      </div>

      {/* Line items table */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '28px' }}>
        <thead>
          <tr style={{ backgroundColor: '#f5f5f5' }}>
            <th style={{ padding: '8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid #ddd', width: '32px' }}>#</th>
            <th style={{ padding: '8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid #ddd' }}>Product</th>
            <th style={{ padding: '8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid #ddd', width: '60px' }}>UOM</th>
            <th style={{ padding: '8px', textAlign: 'right', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid #ddd', width: '90px' }}>Qty Ordered</th>
            <th style={{ padding: '8px', textAlign: 'right', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid #ddd', width: '100px' }}>Unit Cost</th>
            <th style={{ padding: '8px', textAlign: 'right', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', border: '1px solid #ddd', width: '110px' }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {sortedLines.map((line, i) => {
            const product = line.product as { name: string; unit_of_measure: string } | null
            const lineTotal = line.ordered_qty * (line.unit_cost ?? 0)
            return (
              <tr key={line.id}>
                <td style={{ padding: '8px', border: '1px solid #ddd', color: '#888', textAlign: 'right' }}>{i + 1}</td>
                <td style={{ padding: '8px', border: '1px solid #ddd', fontWeight: 500 }}>{product?.name ?? '—'}</td>
                <td style={{ padding: '8px', border: '1px solid #ddd', color: '#555' }}>{product?.unit_of_measure ?? '—'}</td>
                <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {Number(line.ordered_qty).toLocaleString('en-MY', { minimumFractionDigits: 0, maximumFractionDigits: 3 })}
                </td>
                <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {line.unit_cost != null ? formatCurrency(line.unit_cost) : '—'}
                </td>
                <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  {line.unit_cost != null ? formatCurrency(lineTotal) : '—'}
                </td>
              </tr>
            )
          })}
          {sortedLines.length === 0 && (
            <tr>
              <td colSpan={6} style={{ padding: '16px 8px', textAlign: 'center', color: '#aaa', border: '1px solid #ddd' }}>
                No line items
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr style={{ backgroundColor: '#f5f5f5' }}>
            <td colSpan={5} style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right', fontWeight: 600, fontSize: '12px' }}>
              Total
            </td>
            <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              {formatCurrency(subtotal)}
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Notes */}
      {po.notes && (
        <div style={{ marginBottom: '32px', padding: '12px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '4px' }}>
          <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#92400e', marginBottom: '4px' }}>
            Notes
          </div>
          <div style={{ fontSize: '12px', color: '#555' }}>{po.notes}</div>
        </div>
      )}

      {/* Signature row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '24px', marginTop: '48px' }}>
        {[
          'Prepared by',
          'Approved by',
          'Supplier Acknowledgement',
        ].map(label => (
          <div key={label} style={{ borderTop: '1px solid #333', paddingTop: '8px' }}>
            <div style={{ height: '48px' }} />
            <div style={{ fontSize: '10px', color: '#888' }}>{label}</div>
          </div>
        ))}
      </div>

      <script dangerouslySetInnerHTML={{ __html: 'window.onload=()=>window.print()' }} />
    </div>
  )
}
