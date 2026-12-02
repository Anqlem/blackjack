import { balance, expect, placeBetAndDeal, rigShoe, test } from './fixtures'

test.describe('a round of blackjack', () => {
  test('bet, deal, stand and get paid', async ({ page }) => {
    // P: 10, 9 = 19   D: 7, 8 = 15, then draws 5 = 20 → player loses
    await rigShoe(page, ['10', '7', '9', '8'])
    await page.goto('/')
    await expect(balance(page)).toHaveText('1,000')

    await placeBetAndDeal(page, [25, 100])
    await expect(balance(page)).toHaveText('875')
    await expect(page.getByRole('img', { name: 'Face-down card' })).toBeVisible()

    await page.getByRole('button', { name: 'Stand' }).click()
    await expect(page.getByText('Lose')).toBeVisible()
    await expect(page.getByRole('img', { name: 'Face-down card' })).toHaveCount(0)
    await expect(balance(page)).toHaveText('875')
  })

  test('a natural blackjack pays 3:2 immediately', async ({ page }) => {
    await rigShoe(page, ['A', '9', 'K', '7'])
    await page.goto('/')
    await placeBetAndDeal(page, [100])

    await expect(page.getByText('Blackjack!')).toBeVisible()
    await expect(page.getByText('+150')).toBeVisible()
    await expect(balance(page)).toHaveText('1,150')
    await expect(page.getByRole('button', { name: 'Hit' })).toHaveCount(0)
  })

  test('the balance is held back until the dealer has finished', async ({ page }) => {
    // P: 10, 10 = 20   D: 6, 5 = 11 → dealer draws 5, 5 = 21
    await rigShoe(page, ['10', '6', '10', '5'])
    await page.goto('/')
    await placeBetAndDeal(page, [100])
    await page.getByRole('button', { name: 'Stand' }).click()

    // Right after standing, the result is not shown yet: the dealer is still drawing
    await expect(page.getByText('Lose')).toBeHidden()
    await expect(page.getByText('Lose')).toBeVisible()
  })

  test('double down draws one card and doubles the stake', async ({ page }) => {
    // P: 5, 6 = 11 → double, draws 10 = 21   D: 10, 7 = 17
    await rigShoe(page, ['5', '10', '6', '7', '10'])
    await page.goto('/')
    await placeBetAndDeal(page, [100])
    await page.getByRole('button', { name: 'Double' }).click()

    await expect(page.getByText('+200')).toBeVisible()
    await expect(balance(page)).toHaveText('1,200')
  })

  test('splitting a pair plays two hands', async ({ page }) => {
    // P: 8, 8 → split; hands get 3 and 10   D: 10, 6
    await rigShoe(page, ['8', '10', '8', '6', '3', '10'])
    await page.goto('/')
    await placeBetAndDeal(page, [100])

    const split = page.getByRole('button', { name: 'Split' })
    await expect(split).toBeEnabled()
    await split.click()

    await expect(page.locator('.player-hand')).toHaveCount(2)
    await expect(balance(page)).toHaveText('800')
  })
})

test.describe('around the game', () => {
  test('progress survives a page reload', async ({ page }) => {
    await rigShoe(page, ['A', '9', 'K', '7'])
    await page.goto('/')
    await placeBetAndDeal(page, [100])
    await expect(balance(page)).toHaveText('1,150')

    await page.reload()
    await expect(balance(page)).toHaveText('1,150')
  })

  test('rebet repeats the last stake in one tap', async ({ page }) => {
    await rigShoe(page, ['A', '9', 'K', '7', '10', '9', '8', '8'])
    await page.goto('/')
    await placeBetAndDeal(page, [25])
    await page.getByRole('button', { name: /Rebet 25/ }).click()

    await expect(page.getByRole('button', { name: 'Stand' })).toBeVisible()
    await expect(balance(page)).toHaveText('1,012.5')
  })

  test('a broke player can reset the bankroll', async ({ page }) => {
    await rigShoe(page, [], { balance: 3 })
    await page.goto('/')
    await page.getByRole('button', { name: /reset to 1,000/ }).click()
    await expect(balance(page)).toHaveText('1,000')
  })

  test('losing the last chips offers a refill right away', async ({ page }) => {
    // Balance 100, bet it all: P 10, 9 = 19 vs D 7, 8 + 5 = 20 → lose
    await rigShoe(page, ['10', '7', '9', '8'], { balance: 100 })
    await page.goto('/')
    await placeBetAndDeal(page, [100])
    await page.getByRole('button', { name: 'Stand' }).click()
    await expect(page.getByText('Lose')).toBeVisible()
    await expect(balance(page)).toHaveText('0')

    await page.getByRole('button', { name: /reset to 1,000/ }).click()
    await expect(balance(page)).toHaveText('1,000')
  })

  test('quick-bet players are never stuck below the smallest preset', async ({ page }) => {
    // 7 is above the table minimum (5) but below the smallest preset (10)
    await rigShoe(page, [], { balance: 7 })
    await page.goto('/?exp-bet-presets=test')
    await page.getByRole('button', { name: /reset to 1,000/ }).click()
    await expect(balance(page)).toHaveText('1,000')
  })

  test('table rules open and close', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Table rules' }).click()
    const dialog = page.getByRole('dialog', { name: 'Table rules' })
    await expect(dialog).toContainText('Blackjack pays 3 to 2')
    await dialog.getByRole('button', { name: 'Got it' }).click()
    await expect(dialog).toBeHidden()
  })

  test('the layout never scrolls sideways, even mid-animation', async ({ page }) => {
    await rigShoe(page, ['8', '10', '8', '6', '8', '8'])
    await page.goto('/')
    // Record the widest the page gets on every animation frame, not just at the end:
    // cards fly in from off-screen and must never widen the page while they move.
    await page.evaluate(() => {
      const w = window as unknown as { maxOverflow: number }
      w.maxOverflow = 0
      const tick = () => {
        w.maxOverflow = Math.max(w.maxOverflow, document.documentElement.scrollWidth - window.innerWidth)
        requestAnimationFrame(tick)
      }
      tick()
    })

    await placeBetAndDeal(page, [25])
    // Worst case for width: split into several hands
    await page.getByRole('button', { name: 'Split' }).click()
    await page.getByRole('button', { name: 'Split' }).click()
    await expect(page.locator('.player-hand')).toHaveCount(3)
    await page.waitForTimeout(1000) // let every card land

    const maxOverflow = await page.evaluate(() => (window as unknown as { maxOverflow: number }).maxOverflow)
    expect(maxOverflow).toBeLessThanOrEqual(0)
  })

  test('keyboard shortcuts work on desktop', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard shortcuts are a desktop feature')
    await rigShoe(page, ['10', '7', '9', '8'])
    await page.goto('/')
    await page.getByRole('button', { name: 'Add 25' }).click()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Stand' })).toBeVisible()
    await page.keyboard.press('s')
    await expect(page.getByText('Lose')).toBeVisible()
  })
})

test.describe('experiment: bet-presets', () => {
  test('the test variant deals with a single tap', async ({ page }) => {
    await rigShoe(page, ['10', '7', '9', '8'])
    await page.goto('/?exp-bet-presets=test')

    await expect(page.getByRole('button', { name: 'Add 25' })).toHaveCount(0)
    await page.getByRole('group', { name: 'Quick bets' }).getByRole('button', { name: '50', exact: true }).click()

    await expect(page.getByRole('button', { name: 'Stand' })).toBeVisible()
    await expect(balance(page)).toHaveText('950')
  })

  test('a player keeps the same variant across visits', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('cleared')) {
        localStorage.removeItem('blackjack:exp:bet-presets')
        sessionStorage.setItem('cleared', '1')
      }
    })
    await page.goto('/')
    const presets = page.getByRole('group', { name: 'Quick bets' })
    const chips = page.getByRole('group', { name: 'Chips' })
    await expect(presets.or(chips)).toBeVisible()
    const first = (await presets.count()) > 0 ? 'test' : 'control'

    for (let i = 0; i < 3; i++) {
      await page.reload()
      await expect(first === 'test' ? presets : chips).toBeVisible()
    }
  })

  test('the control variant keeps chips and Deal', async ({ page }) => {
    await page.goto('/?exp-bet-presets=control')
    await expect(page.getByRole('button', { name: 'Add 25' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Quick bets' })).toHaveCount(0)
  })
})
