// Clear the previous login's cart before the drop-ins read browser storage.
import '../../scripts/cart-session.js';
import { events } from '@dropins/tools/event-bus.js';
import {
  createScopedSelector, createFragment, getCartAddress, isVirtualCart, setAddressOnCart,
  estimateShippingCost, transformCartAddressToFormValues, validateForms,
} from '@dropins/storefront-checkout/lib/utils.js';
import * as checkoutApi from '@dropins/storefront-checkout/api.js';
import { render as CheckoutProvider } from '@dropins/storefront-checkout/render.js';
import BillToShippingAddress from '@dropins/storefront-checkout/containers/BillToShippingAddress.js';
import LoginForm from '@dropins/storefront-checkout/containers/LoginForm.js';
import OutOfStock from '@dropins/storefront-checkout/containers/OutOfStock.js';
import PaymentMethods from '@dropins/storefront-checkout/containers/PaymentMethods.js';
import PlaceOrder from '@dropins/storefront-checkout/containers/PlaceOrder.js';
import ServerError from '@dropins/storefront-checkout/containers/ServerError.js';
import ShippingMethods from '@dropins/storefront-checkout/containers/ShippingMethods.js';
import { render as AccountProvider } from '@dropins/storefront-account/render.js';
import Addresses from '@dropins/storefront-account/containers/Addresses.js';
import AddressForm from '@dropins/storefront-account/containers/AddressForm.js';
import * as cartApi from '@dropins/storefront-cart/api.js';
import { render as CartProvider } from '@dropins/storefront-cart/render.js';
import CartSummaryList from '@dropins/storefront-cart/containers/CartSummaryList.js';
import OrderSummary from '@dropins/storefront-cart/containers/OrderSummary.js';
import * as orderApi from '@dropins/storefront-order/api.js';
import { render as OrderProvider } from '@dropins/storefront-order/render.js';
import OrderStatus from '@dropins/storefront-order/containers/OrderStatus.js';
import CustomerDetails from '@dropins/storefront-order/containers/CustomerDetails.js';
import OrderCostSummary from '@dropins/storefront-order/containers/OrderCostSummary.js';
import OrderProductList from '@dropins/storefront-order/containers/OrderProductList.js';
import { readRows } from '../../scripts/gate.js';
import {
  initializeCheckout, commercePlaceholder, basketThumbnail, customerSession,
} from '../../scripts/commerce.js';

const LOGIN_FORM_NAME = 'login-form';
const SHIPPING_FORM_NAME = 'selectedShippingAddress';
const BILLING_FORM_NAME = 'selectedBillingAddress';
const DEBOUNCE_TIME = 1000;

function layout() {
  return createFragment(`
    <div class="checkout-content">
      <div class="checkout-main">
        <div class="checkout-server-error"></div>
        <div class="checkout-out-of-stock"></div>
        <section class="checkout-step checkout-login"></section>
        <section class="checkout-step">
          <h2 class="checkout-step-title" data-step="delivery"></h2>
          <div class="checkout-shipping-form"></div>
          <div class="checkout-bill-to-shipping"></div>
        </section>
        <section class="checkout-step checkout-billing">
          <h2 class="checkout-step-title" data-step="billing"></h2>
          <div class="checkout-billing-form"></div>
        </section>
        <section class="checkout-step checkout-delivery"></section>
        <section class="checkout-step checkout-payment"></section>
        <div class="checkout-place-order"></div>
      </div>
      <aside class="checkout-aside">
        <div class="checkout-order-summary"></div>
        <div class="checkout-cart-summary"></div>
      </aside>
    </div>
  `);
}

function addressForm(container, formRef, data, type, signedIn) {
  const isShipping = type === 'shipping';
  const cartAddress = getCartAddress(data, type);
  const hasCartAddress = Boolean(isShipping ? data.shippingAddresses?.[0] : data.billingAddress);
  const setOnCart = setAddressOnCart({ type, debounceMs: DEBOUNCE_TIME });
  const estimate = isShipping ? estimateShippingCost({ debounceMs: DEBOUNCE_TIME }) : null;
  const storeConfig = checkoutApi.getStoreConfigCache();
  let first = true;
  if (signedIn) {
    return AccountProvider.render(Addresses, {
      contextMode: 'checkout',
      selectable: true,
      selectShipping: isShipping,
      selectBilling: !isShipping,
      fieldIdPrefix: type,
      formName: isShipping ? SHIPPING_FORM_NAME : BILLING_FORM_NAME,
      forwardFormRef: formRef,
      showSaveCheckBox: true,
      withHeader: false,
      hideActionFormButtons: true,
      onAddressData: (values) => {
        if (values) setOnCart(values);
      },
    })(container);
  }
  return AccountProvider.render(AddressForm, {
    className: `checkout-${type}-form__address-form`,
    fieldIdPrefix: type,
    formName: isShipping ? SHIPPING_FORM_NAME : BILLING_FORM_NAME,
    forwardFormRef: formRef,
    hideActionFormButtons: true,
    inputsDefaultValueSet: cartAddress
      ? transformCartAddressToFormValues(cartAddress)
      : { countryCode: storeConfig?.defaultCountry || 'GB' },
    isOpen: true,
    onChange: (values) => {
      if (!first || !hasCartAddress) setOnCart(values);
      if (estimate && !hasCartAddress) estimate(values);
      first = false;
    },
    showBillingCheckBox: false,
    showFormLoader: false,
    showShippingCheckBox: false,
  })(container);
}

async function renderConfirmation(block, orderData, wording) {
  window.scrollTo(0, 0);
  const fragment = createFragment(`
    <div class="checkout-confirmation">
      <div class="checkout-confirmation-main">
        <h1 class="checkout-confirmation-title"></h1>
        <p class="checkout-confirmation-number"></p>
        <div class="checkout-confirmation-status"></div>
        <div class="checkout-confirmation-customer"></div>
      </div>
      <aside class="checkout-confirmation-aside">
        <div class="checkout-confirmation-costs"></div>
        <div class="checkout-confirmation-products"></div>
        <p><a class="button" href="${wording.continueUrl}">${wording.continueLabel}</a></p>
      </aside>
    </div>
  `);
  const $ = createScopedSelector(fragment);
  $('.checkout-confirmation-title').textContent = wording.thanks;
  $('.checkout-confirmation-number').textContent = `Order number ${orderData.number}`;
  block.replaceChildren(fragment);
  // placeOrder only emits order/placed; the order containers wait for order/data.
  events.emit('order/data', orderData);
  await Promise.all([
    OrderProvider.render(OrderStatus, { slots: { OrderActions: () => null } })(block.querySelector('.checkout-confirmation-status')),
    OrderProvider.render(CustomerDetails)(block.querySelector('.checkout-confirmation-customer')),
    OrderProvider.render(OrderCostSummary)(block.querySelector('.checkout-confirmation-costs')),
    OrderProvider.render(OrderProductList)(block.querySelector('.checkout-confirmation-products')),
  ]);
}

/**
 * Guest or signed-in checkout, using the Adobe Commerce checkout, cart, account and order
 * drop-ins against ACCS. Sign-in is left to the pa-oauth-gate Worker, so the
 * email step never offers a Commerce sign-in. Authored rows (wording only):
 *   Empty    | text shown when the shop's basket service is not connected
 *   Basket   | link back to the basket (default /cart), used when it is empty
 *   Thanks   | heading on the confirmation
 *   Continue | link for "Continue shopping" on the confirmation (default /products)
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const rows = readRows(block);
  const text = (key, fallback) => rows.get(key)?.textContent.trim() || fallback;
  const href = (key, fallback) => rows.get(key)?.querySelector('a')?.getAttribute('href') || fallback;
  const basketUrl = href('basket', '/cart');
  const wording = {
    thanks: text('thanks', 'Thank you for your order'),
    continueUrl: href('continue', '/products'),
    continueLabel: rows.get('continue')?.textContent.trim() || 'Continue shopping',
  };
  const unavailable = text('empty', 'Checkout will appear here once the shop is connected.');
  block.replaceChildren();

  if (!await initializeCheckout()) {
    block.append(commercePlaceholder(unavailable));
    return;
  }

  const { signedIn } = await customerSession();
  const redirectIfEmpty = (cart) => {
    if (events.lastPayload('order/placed')) return;
    if (cart === null || cart?.items?.length === 0) window.location.href = basketUrl;
  };
  redirectIfEmpty(events.lastPayload('cart/initialized'));

  const fragment = layout();
  const $ = createScopedSelector(fragment);
  const $content = $('.checkout-content');
  const $billingSection = $('.checkout-billing');
  $('[data-step="delivery"]').textContent = 'Delivery address';
  $('[data-step="billing"]').textContent = 'Billing address';
  block.append(fragment);

  const login = block.querySelector('.checkout-login');
  const gateForm = (label, action) => {
    const form = document.createElement('form');
    form.method = 'post';
    form.action = action;
    const button = document.createElement('button');
    button.type = 'submit';
    button.textContent = label;
    form.append(button);
    return form;
  };
  if (!signedIn) {
    login.before(gateForm('Sign in', '/.auth/switch?returnTo=/checkout'));
  } else {
    login.hidden = true;
    window.addEventListener('poppy-step-up', () => {
      const step = gateForm('Verify your identity', '/.auth/step-up?returnTo=/checkout');
      block.prepend(step);
      step.querySelector('button').focus();
    }, { once: true });
  }

  const shippingFormRef = { current: null };
  const billingFormRef = { current: null };
  let shippingForm;
  let billingForm;

  const handleValidation = () => validateForms([
    ...(!signedIn ? [{ name: LOGIN_FORM_NAME }] : []),
    { name: SHIPPING_FORM_NAME, ref: shippingFormRef },
    { name: BILLING_FORM_NAME, ref: billingFormRef },
  ]);

  const handlePlaceOrder = async ({ cartId }) => {
    block.classList.add('checkout-placing');
    try {
      await orderApi.placeOrder(cartId);
    } finally {
      block.classList.remove('checkout-placing');
    }
  };

  await Promise.all([
    CheckoutProvider.render(ServerError, {
      autoScroll: true,
      onRetry: () => $content.classList.remove('checkout-content-error'),
      onServerError: () => $content.classList.add('checkout-content-error'),
    })(block.querySelector('.checkout-server-error')),
    CheckoutProvider.render(OutOfStock, {
      routeCart: () => basketUrl,
      onCartProductsUpdate: (items) => cartApi.updateProductsFromCart(items).catch(() => {}),
    })(block.querySelector('.checkout-out-of-stock')),
    !signedIn && CheckoutProvider.render(LoginForm, { name: LOGIN_FORM_NAME })(block.querySelector('.checkout-login')),
    CheckoutProvider.render(BillToShippingAddress, {
      onChange: (checked) => {
        const values = events.lastPayload('checkout/addresses/billing');
        if (!checked && values) setAddressOnCart({ type: 'billing' })(values);
      },
    })(block.querySelector('.checkout-bill-to-shipping')),
    CheckoutProvider.render(ShippingMethods)(block.querySelector('.checkout-delivery')),
    CheckoutProvider.render(PaymentMethods)(block.querySelector('.checkout-payment')),
    CheckoutProvider.render(PlaceOrder, { handleValidation, handlePlaceOrder })(block.querySelector('.checkout-place-order')),
    CartProvider.render(OrderSummary)(block.querySelector('.checkout-order-summary')),
    CartProvider.render(CartSummaryList, {
      variant: 'secondary',
      routeCart: () => basketUrl,
      slots: { Thumbnail: basketThumbnail },
    })(block.querySelector('.checkout-cart-summary')),
  ]);

  const showForms = async (data) => {
    if (!data) return;
    const $shipping = block.querySelector('.checkout-shipping-form');
    if (isVirtualCart(data)) {
      shippingForm?.remove();
      shippingForm = null;
      $shipping.replaceChildren();
    } else if (!shippingForm) {
      shippingForm = await addressForm($shipping, shippingFormRef, data, 'shipping', signedIn);
    }
    if (!billingForm) {
      billingForm = await addressForm(block.querySelector('.checkout-billing-form'), billingFormRef, data, 'billing', signedIn);
    }
  };

  events.on('checkout/initialized', showForms, { eager: true });
  events.on('checkout/updated', showForms);
  events.on('checkout/values', ({ isBillToShipping }) => {
    $billingSection.hidden = Boolean(isBillToShipping);
  });
  events.on('cart/initialized', redirectIfEmpty, { eager: true });
  events.on('cart/data', redirectIfEmpty);
  events.on('order/placed', async (orderData) => {
    document.title = 'Order confirmation | Poppy Clothing';
    await renderConfirmation(block, orderData, wording);
  });
}
