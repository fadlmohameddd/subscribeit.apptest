(function () {
  var roots = document.querySelectorAll('[id^="subscribeit-"]');
  if (!roots.length) return;

  roots.forEach(function (root) {
    var button = root.querySelector('[data-subscribeit-button]');
    var intervalSelect = root.querySelector('[data-subscribeit-interval]');
    var messageEl = root.querySelector('[data-subscribeit-message]');

    if (!button || !intervalSelect) {
      return;
    }

    button.addEventListener('click', async function () {
      var shop = root.getAttribute('data-shop');
      var customerId = root.getAttribute('data-customer-id');

      if (!customerId) {
        if (messageEl) messageEl.textContent = 'Please log in to subscribe.';
        return;
      }

      var variantInput = document.querySelector('form[action*="/cart/add"] [name="id"]');
      var variantId = (variantInput && variantInput.value) || root.getAttribute('data-default-variant-id');
      var intervalDays = Number(intervalSelect.value);

      try {
        var response = await fetch('/apps/subscribeit/subscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            shop: shop,
            customer_id: customerId,
            variant_id: variantId,
            interval_days: intervalDays,
          }),
        });

        var json = await response.json();
        if (!response.ok || !json.ok) {
          throw new Error(json.error || 'Subscribe failed');
        }

        if (messageEl) {
          messageEl.textContent = 'Subscribed.';
        }
      } catch (error) {
        if (messageEl) {
          messageEl.textContent = error && error.message ? error.message : 'Subscribe failed';
        }
      }
    });
  });
})();
