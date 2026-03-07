import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { formatDate } from '@/lib/utils'

export default async function DeliveryNotePrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  const { data: dn } = await supabase
    .from('delivery_notes')
    .select(`
      id,
      dn_number,
      delivery_date,
      driver_name,
      vehicle_number,
      notes,
      status,
      customer:customers ( name, billing_address, billing_city, billing_postcode, billing_state, phone ),
      invoice:invoices ( invoice_number ),
      lines:delivery_note_lines (
        id,
        description,
        quantity,
        unit_of_measure,
        sort_order,
        product:products ( name, sku )
      )
    `)
    .eq('id', id)
    .single()

  if (!dn) return notFound()

  const { data: org } = await supabase
    .from('organizations')
    .select('name, address, city, postcode, state, phone, email')
    .limit(1)
    .single()

  const sortedLines = [...(dn.lines ?? [])].sort((a, b) => a.sort_order - b.sort_order)

  const customer = dn.customer as {
    name: string
    billing_address: string | null
    billing_city: string | null
    billing_postcode: string | null
    billing_state: string | null
    phone: string | null
  } | null

  const invoice = dn.invoice as { invoice_number: string } | null

  const customerAddress = [
    customer?.billing_address,
    customer?.billing_city,
    customer?.billing_postcode,
    customer?.billing_state,
  ]
    .filter(Boolean)
    .join(', ')

  const orgAddress = org
    ? [org.address, org.city, org.postcode, org.state].filter(Boolean).join(', ')
    : null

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
          <div style={{ fontSize: '18px', fontWeight: 700, fontFamily: 'monospace', marginBottom: '4px' }}>
            {dn.dn_number}
          </div>
          <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>
            Date: {formatDate(dn.delivery_date)}
          </div>
          {invoice?.invoice_number && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>
              Invoice: {invoice.invoice_number}
            </div>
          )}
          {dn.driver_name && (
            <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>
              Driver: {dn.driver_name}
            </div>
          )}
          {dn.vehicle_number && (
            <div style={{ color: '#555', fontSize: '11px' }}>
              Vehicle: {dn.vehicle_number}
            </div>
          )}
        </div>
      </div>

      {/* Divider */}
      <hr style={{ border: 'none', borderTop: '1px solid #ddd', marginBottom: '24px' }} />

      {/* Bill-to */}
      <div style={{ marginBottom: '28px' }}>
        <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#888', marginBottom: '6px' }}>
          Deliver To
        </div>
        <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '3px' }}>
          {customer?.name ?? '—'}
        </div>
        {customerAddress && (
          <div style={{ color: '#555', fontSize: '11px', marginBottom: '2px' }}>{customerAddress}</div>
        )}
        {customer?.phone && (
          <div style={{ color: '#555', fontSize: '11px' }}>{customer.phone}</div>
        )}
      </div>

      {/* Items table */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '28px' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #111' }}>
            <th style={{ padding: '6px 8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', width: '36px' }}>#</th>
            <th style={{ padding: '6px 8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Product</th>
            <th style={{ padding: '6px 8px', textAlign: 'right', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', width: '80px' }}>Qty</th>
            <th style={{ padding: '6px 8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', width: '60px' }}>UOM</th>
          </tr>
        </thead>
        <tbody>
          {sortedLines.map((line, i) => {
            const product = line.product as { name: string; sku: string } | null
            return (
              <tr key={line.id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '8px', color: '#888' }}>{i + 1}</td>
                <td style={{ padding: '8px' }}>
                  <div style={{ fontWeight: 500 }}>{product?.name ?? line.description}</div>
                  {product?.name && line.description !== product.name && (
                    <div style={{ fontSize: '10px', color: '#888' }}>{line.description}</div>
                  )}
                  {product?.sku && (
                    <div style={{ fontSize: '10px', color: '#aaa', fontFamily: 'monospace' }}>{product.sku}</div>
                  )}
                </td>
                <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {Number(line.quantity).toLocaleString('en-MY', { minimumFractionDigits: 0, maximumFractionDigits: 3 })}
                </td>
                <td style={{ padding: '8px', color: '#555' }}>{line.unit_of_measure}</td>
              </tr>
            )
          })}
          {sortedLines.length === 0 && (
            <tr>
              <td colSpan={4} style={{ padding: '16px 8px', textAlign: 'center', color: '#aaa' }}>
                No items
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Notes */}
      {dn.notes && (
        <div style={{ marginBottom: '32px', padding: '12px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '4px' }}>
          <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#92400e', marginBottom: '4px' }}>
            Notes
          </div>
          <div style={{ fontSize: '12px', color: '#555' }}>{dn.notes}</div>
        </div>
      )}

      {/* Signature row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '24px', marginTop: '48px' }}>
        {[
          'Delivered by (Signature & Name)',
          'Received by (Signature & Name)',
          'Date Received',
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
