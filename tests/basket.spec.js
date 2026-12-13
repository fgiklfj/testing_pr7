/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */
const { test, expect } = require('@playwright/test')
class Basket {
  constructor (page) {
    this.page = page
    this.rows = page.locator('mat-row')
    this.total = page.locator('#price')
    this.checkout = page.locator('#checkoutButton')
  }

  async openShop () {
    await this.page.goto('/')
    await this.page.getByRole('button', { name: 'Close Welcome Banner', exact: true }).click()
    await this.page.getByRole('button', { name: 'dismiss cookie message', exact: true }).click()
    await expect(this.page.locator('app-product').first()).toBeVisible()
  }

  async add (name) {
    const searchButton = this.page.getByRole('button', { name: 'Open search', exact: true })
    if (await searchButton.isVisible()) await searchButton.click()
    const search = this.page.locator('#searchQuery input')
    await search.fill(name)
    await search.press('Enter')
    const card = this.page.locator('app-product').filter({
      has: this.page.locator('.name').getByText(name, { exact: true })
    })
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Add to Basket', exact: true }).click()
  }

  async open () {
    await this.page.getByRole('button', { name: 'Show the shopping cart', exact: true }).click()
    await expect(this.page).toHaveURL(/#\/basket$/)
    await expect(this.page.locator('app-purchase-basket h1')).toContainText('Your Basket')
  }

  row (name) {
    return this.rows.filter({
      has: this.page.locator('.mat-column-product').getByText(name, { exact: true })
    })
  }

  quantity (name) {
    return this.row(name).locator('.mat-column-quantity .cell-initial-font')
  }

  async increase (name) {
    await this.row(name).locator('button').filter({ has: this.page.locator('.fa-plus-square') }).click()
  }

  async decrease (name) {
    await this.row(name).locator('button').filter({ has: this.page.locator('.fa-minus-square') }).click()
  }

  async remove (name) {
    await this.row(name).locator('.mat-column-remove button').click()
  }

  async attach (testInfo) {
    await testInfo.attach('basket-state', {
      body: Buffer.from(JSON.stringify({
        rows: await this.rows.allTextContents(),
        total: await this.total.innerText()
      }, null, 2)),
      contentType: 'application/json'
    })
  }
}

const apple = 'Apple Juice (1000ml)'
const orange = 'Orange Juice (1000ml)'
const melon = 'Melon Juice (1000ml)'

test.describe('Корзина гостя', () => {
  let basket

  test.beforeEach(async ({ page }) => {
    basket = new Basket(page)
    await test.step('Открыть каталог в новом контексте браузера', () => basket.openShop())
  })

  test('TC-01. Добавление товара в корзину', async () => {
    await test.step('Добавить Apple Juice из каталога', () => basket.add(apple))
    await test.step('Перейти в корзину', () => basket.open())
    await test.step('Проверить товар и количество 1', async () => {
      await expect(basket.rows).toHaveCount(1)
      await expect(basket.row(apple)).toBeVisible()
      await expect(basket.quantity(apple)).toHaveText('1')
    })
  })

  test('TC-02. Удаление товара из корзины', async () => {
    await test.step('Добавить два разных товара и открыть корзину', async () => {
      await basket.add(apple)
      await basket.add(orange)
      await basket.open()
      await expect(basket.rows).toHaveCount(2)
      await expect(basket.total).toHaveText('Total Price: 4.98¤')
    })
    await test.step('Удалить Apple Juice', () => basket.remove(apple))
    await test.step('Проверить оставшийся товар и пересчёт суммы', async () => {
      await expect(basket.row(apple)).toHaveCount(0)
      await expect(basket.rows).toHaveCount(1)
      await expect(basket.row(orange)).toBeVisible()
      await expect(basket.total).toHaveText('Total Price: 2.99¤')
    })
  })

  test('TC-03. Отображение стоимости товара в корзине', async () => {
    await basket.add(apple)
    await basket.open()
    await expect(basket.quantity(apple)).toHaveText('1')
    await test.step('Увеличить количество до двух', async () => {
      await basket.increase(apple)
      await expect(basket.quantity(apple)).toHaveText('2')
    })
    await test.step('Проверить два десятичных знака у цены и итоговой суммы', async () => {
      await expect(basket.row(apple).locator('.mat-column-price')).toHaveText(/^\s*\d+\.\d{2}¤\s*$/)
      await expect(basket.total).toHaveText(/^Total Price: \d+\.\d{2}¤$/)
    })
  })

  test('TC-04. Корректность расчёта стоимости товара', async ({ page }, testInfo) => {
    await test.step('Добавить Melon Juice с ценой 2.49', async () => {
      await basket.add(melon)
      await basket.open()
      await expect(basket.row(melon).locator('.mat-column-price')).toHaveText('2.49¤')
    })
    await test.step('Увеличить количество до трёх', async () => {
      await basket.increase(melon)
      await expect(basket.quantity(melon)).toHaveText('2')
      await basket.increase(melon)
      await expect(basket.quantity(melon)).toHaveText('3')
    })
    await basket.attach(testInfo)
    await testInfo.attach('basket-before-total-check', { body: await page.screenshot(), contentType: 'image/png' })
    await test.step('Проверить итог 7.47, рассчитанный в целых сотых', async () => {
      const expected = (249 * 3 / 100).toFixed(2)
      await expect(basket.total).toHaveText(`Total Price: ${expected}¤`)
    })
  })

  test('TC-05. Изменение количества товара в корзине', async () => {
    await basket.add(apple)
    await basket.open()
    await expect(basket.quantity(apple)).toHaveText('1')
    await test.step('Нажать плюс и проверить количество 2', async () => {
      await basket.increase(apple)
      await expect(basket.quantity(apple)).toHaveText('2')
    })
    await test.step('Нажать минус и проверить количество 1', async () => {
      await basket.decrease(apple)
      await expect(basket.quantity(apple)).toHaveText('1')
    })
  })

  test('TC-06. Попытка уменьшения количества ниже минимального значения', async () => {
    await basket.add(apple)
    await basket.open()
    await expect(basket.quantity(apple)).toHaveText('1')
    await test.step('Попытаться уменьшить количество с 1 до 0', () => basket.decrease(apple))
    await test.step('Проверить минимальное количество 1 и неизменную сумму', async () => {
      await expect(basket.quantity(apple)).toHaveText('1')
      await expect(basket.rows).toHaveCount(1)
      await expect(basket.total).toHaveText('Total Price: 1.99¤')
    })
  })

  test('TC-07. Удаление последнего товара из корзины', async () => {
    await basket.add(apple)
    await basket.open()
    await expect(basket.rows).toHaveCount(1)
    await test.step('Удалить единственный товар', () => basket.remove(apple))
    await test.step('Проверить пустую корзину, нулевую сумму и недоступное оформление', async () => {
      await expect(basket.rows).toHaveCount(0)
      await expect(basket.total).toHaveText('Total Price: 0¤')
      await expect(basket.checkout).toBeDisabled()
    })
  })
})
