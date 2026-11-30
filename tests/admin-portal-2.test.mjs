import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeDashboardAnalytics,
  computeReportsSummary,
  computeCustomerDirectory,
  validateEnquiryTransition,
  sanitizeCsvCell,
  buildCsv,
} from '../lib/admin/portal-utils.ts';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

function makeOrder(overrides = {}) {
  return {
    id: 'ord_1',
    orderRef: 'LYV-20261130-ABC12',
    customer: {
      fullName: 'Rohan Mehta',
      mobile: '9876543210',
      email: 'rohan@gmail.com',
      houseFlat: '12A',
      streetLocality: 'MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560001',
    },
    items: [
      {
        productId: 'prod_1',
        variantId: 'var_1',
        sku: 'LYV-TEE-L',
        name: 'LYVEN Oversized Tee',
        slug: 'lyven-oversized-tee',
        size: 'L',
        color: 'Black',
        quantity: 2,
        unitPricePaise: 50000,
        totalPricePaise: 100000,
        image: '',
      },
    ],
    subtotalPaise: 100000,
    deliveryChargePaise: 0,
    taxPaise: 0,
    totalPaise: 100000,
    paymentMethod: 'ONLINE',
    paymentStatus: 'PAID',
    fulfilmentStatus: 'CONFIRMED',
    createdAt: '2026-11-29T10:00:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
    ...overrides,
  };
}

describe('Admin Portal 2.0 — Final Product Scope Cleanup', () => {
  it('removes coupon and refund routes/pages while keeping core storefront and 8 admin modules', () => {
    assert.equal(exists('app/admin/promotions'), false);
    assert.equal(exists('app/api/admin/promotions'), false);
    assert.equal(exists('app/api/coupons'), false);
    assert.equal(exists('app/api/admin/orders/refund'), false);

    const checkout = read('app/checkout/page.tsx');
    assert.equal(checkout.includes('Promo / Coupon Code'), false);
    assert.equal(checkout.includes('/api/coupons/validate'), false);

    const createRoute = read('app/api/orders/create/route.ts');
    assert.equal(createRoute.includes('redeemCouponAtomic'), false);
    assert.equal(createRoute.includes('couponCode'), false);

    const ordersPage = read('app/admin/orders/page.tsx');
    assert.equal(ordersPage.includes('Issue Razorpay Refund'), false);

    const shell = read('components/admin/AdminShell.tsx');
    assert.equal(shell.includes('/admin/promotions'), false);
    assert.equal(shell.includes('/admin/inventory'), false);
  });
});

describe('Admin Portal 2.0 — Analytics & KPIs', () => {
  it('computes In Fulfilment as CONFIRMED + PROCESSING + READY_FOR_DISPATCH and excludes unpaid/cancelled/returned from collected revenue', () => {
    const orders = [
      makeOrder({ id: 'o1', fulfilmentStatus: 'CONFIRMED', paymentStatus: 'PAID', totalPaise: 100000 }),
      makeOrder({ id: 'o2', fulfilmentStatus: 'PROCESSING', paymentStatus: 'PAID', totalPaise: 50000 }),
      makeOrder({ id: 'o3', fulfilmentStatus: 'READY_FOR_DISPATCH', paymentMethod: 'COD', paymentStatus: 'PENDING', totalPaise: 80000 }),
      makeOrder({ id: 'o4', fulfilmentStatus: 'DELIVERED', paymentStatus: 'PAID', totalPaise: 120000 }),
      makeOrder({ id: 'o5', fulfilmentStatus: 'CANCELLED', paymentStatus: 'REFUNDED', totalPaise: 90000 }),
      makeOrder({ id: 'o6', fulfilmentStatus: 'FAILED_DELIVERY', paymentMethod: 'COD', paymentStatus: 'PENDING', totalPaise: 40000 }),
    ];

    const res = computeDashboardAnalytics(orders, 'all');
    assert.equal(res.kpis.totalOrders, 6);
    assert.equal(res.kpis.inFulfilmentOrders, 3);
    assert.equal(res.kpis.totalRevenuePaise, 270000);
    assert.equal(res.kpis.pendingCodPaise, 120000);
    assert.equal(res.kpis.deliveredOrders, 1);
    assert.equal(res.kpis.cancelledReturnedOrders, 1);
    assert.equal(res.failedDeliveryAlerts.length, 1);
  });

  it('returns genuine zeroes on an empty database', () => {
    const res = computeDashboardAnalytics([], '30d');
    assert.equal(res.kpis.totalOrders, 0);
    assert.equal(res.kpis.totalRevenuePaise, 0);
    assert.equal(res.recentOrders.length, 0);
    assert.equal(res.topProducts.length, 0);
  });
});

describe('Admin Portal 2.0 — Reports & CSV Safety', () => {
  it('computes gross sales, net sales, paid revenue, pending COD, and 5% GST', () => {
    const orders = [
      makeOrder({ id: 'o1', subtotalPaise: 100000, totalPaise: 100000, paymentStatus: 'PAID', paymentMethod: 'ONLINE' }),
      makeOrder({ id: 'o2', subtotalPaise: 80000, totalPaise: 80000, paymentStatus: 'PENDING', paymentMethod: 'COD' }),
      makeOrder({ id: 'o3', subtotalPaise: 50000, totalPaise: 50000, paymentStatus: 'REFUNDED', paymentMethod: 'ONLINE', fulfilmentStatus: 'RETURNED' }),
    ];

    const rep = computeReportsSummary(orders, 'all');
    assert.equal(rep.grossSalesPaise, 230000);
    assert.equal(rep.netSalesPaise, 180000);
    assert.equal(rep.paidRevenuePaise, 100000);
    assert.equal(rep.pendingCodPaise, 80000);
    assert.equal(rep.taxableValuePaise + rep.totalGstPaise, rep.paidRevenuePaise);
  });

  it('neutralizes CSV formula injection payloads', () => {
    assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(sanitizeCsvCell('+1234'), `"' +1234"`.replace(' ', ''));
    const csv = buildCsv(['Name', 'Note'], [['Alice', '@SUM(A1:A2)']]);
    assert.ok(csv.includes(`"'@SUM(A1:A2)"`));
  });
});

describe('Admin Portal 2.0 — Customer CRM & Enquiries', () => {
  it('aggregates customers, detects repeat buyers, and excludes cancelled/failed/refunded from LTV', () => {
    const orders = [
      makeOrder({ id: 'o1', totalPaise: 100000, createdAt: '2026-11-01T10:00:00.000Z' }),
      makeOrder({ id: 'o2', totalPaise: 60000, createdAt: '2026-11-15T10:00:00.000Z' }),
      makeOrder({ id: 'o3', totalPaise: 90000, fulfilmentStatus: 'CANCELLED', paymentStatus: 'REFUNDED', createdAt: '2026-11-20T10:00:00.000Z' }),
      makeOrder({
        id: 'o4',
        customer: { ...makeOrder().customer, fullName: 'Priya Nair', mobile: '9988776655', email: 'priya@gmail.com' },
        totalPaise: 75000,
        createdAt: '2026-11-18T10:00:00.000Z',
      }),
    ];

    const all = computeCustomerDirectory(orders, { page: 1, limit: 10 });
    assert.equal(all.total, 2);
    const rohan = all.items.find((c) => c.mobile === '9876543210');
    assert.ok(rohan);
    assert.equal(rohan.totalOrders, 3);
    assert.equal(rohan.validOrdersCount, 2);
    assert.equal(rohan.lifetimeValuePaise, 160000);
    assert.equal(rohan.isRepeat, true);

    const repeatOnly = computeCustomerDirectory(orders, { repeatOnly: true });
    assert.equal(repeatOnly.total, 1);
    assert.equal(repeatOnly.items[0].mobile, '9876543210');
  });

  it('enforces custom design enquiry status transitions', () => {
    assert.equal(validateEnquiryTransition('NEW', 'IN_DISCUSSION').valid, true);
    assert.equal(validateEnquiryTransition('COMPLETED', 'ARCHIVED').valid, true);
    assert.equal(validateEnquiryTransition('NEW', 'COMPLETED').valid, false);
  });
});

describe('Admin Portal 2.0 — Security, Schema & Unrestricted Deletion', () => {
  it('enforces server-side /admin/* protection in proxy.ts and removes hardcoded dev password hint', () => {
    const proxy = read('proxy.ts');
    assert.ok(proxy.includes("pathname.startsWith('/admin')"));
    assert.ok(proxy.includes('verifyAdminToken'));
    assert.ok(proxy.includes("'/admin/login'"));

    const loginPage = read('app/admin/login/page.tsx');
    assert.equal(loginPage.includes('lyvenadmin2026'), false);
  });

  it('protects every /api/admin/* route with isAuthenticatedAdmin and rate limiting', () => {
    const adminRoutes = [
      'app/api/admin/analytics/route.ts',
      'app/api/admin/orders/route.ts',
      'app/api/admin/products/route.ts',
      'app/api/admin/customers/route.ts',
      'app/api/admin/enquiries/route.ts',
      'app/api/admin/reports/route.ts',
      'app/api/admin/activity/route.ts',
      'app/api/admin/settings/route.ts',
    ];
    for (const r of adminRoutes) {
      const src = read(r);
      assert.ok(src.includes('isAuthenticatedAdmin'), `${r} missing isAuthenticatedAdmin`);
      assert.ok(src.includes('checkRateLimit'), `${r} missing checkRateLimit`);
    }
  });

  it('fixes empty DB demo fallback, test-order once-only stock restore, and tightens isTestOrderRow', () => {
    const repo = read('lib/db/repository.ts');
    assert.ok(repo.includes('LYVEN_ENABLE_DEMO_ORDERS'));
    assert.ok(repo.includes('test_stock_restored'));
    assert.ok(repo.includes('getAllVariantsMap'));
    assert.equal(repo.includes("email.endsWith('@example.com')"), false);
    assert.equal(repo.includes("ref.includes('RACE')"), false);
  });

  it('removes all order deletion restrictions and warns clearly without implying Razorpay refund', () => {
    const repo = read('lib/db/repository.ts');
    assert.ok(repo.includes('canPermanentlyDelete: true'));
    assert.equal(repo.includes('Permanent deletion is blocked'), false);

    const ordersApi = read('app/api/admin/orders/route.ts');
    assert.ok(ordersApi.includes("let hardDelete = hardDeleteParam !== 'false'"));
    assert.ok(ordersApi.includes("actionType: result.archived ? 'ORDER_ARCHIVED' : 'ORDER_DELETED'"));
    assert.ok(ordersApi.includes("actionType: 'TEST_ORDER_DELETED'"));
    assert.equal(ordersApi.includes('payments.refund'), false);

    const ordersPage = read('app/admin/orders/page.tsx');
    assert.ok(ordersPage.includes('does NOT reverse or refund any Razorpay transaction'));
    assert.ok(ordersPage.includes('Delete order ${order.orderRef}'));
  });

  it('preserves LYVEN brand palette (no burgundy) and clean Admin 2.0 migration SQL', () => {
    const uiFiles = [
      'components/admin/AdminShell.tsx',
      'components/admin/AdminUI.tsx',
      'app/admin/page.tsx',
      'app/admin/orders/page.tsx',
      'app/admin/products/page.tsx',
      'app/admin/customers/page.tsx',
      'app/admin/enquiries/page.tsx',
      'app/admin/reports/page.tsx',
      'app/admin/activity/page.tsx',
      'app/admin/settings/page.tsx',
    ];
    for (const f of uiFiles) {
      const content = read(f).toLowerCase();
      assert.equal(content.includes('#5c1124'), false, `${f} must not use burgundy`);
      assert.equal(content.includes('burgundy'), false, `${f} must not mention burgundy`);
    }

    const sql = read('supabase/migrations/20261130_admin_portal_2_upgrade.sql');
    assert.ok(sql.includes('admin_audit_logs'));
    assert.ok(sql.includes('store_settings'));
    assert.ok(sql.includes('test_stock_restored'));
    assert.equal(sql.includes('coupons'), false);
    assert.equal(sql.includes('order_refunds'), false);
  });
});
