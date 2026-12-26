import re, time
from playwright.sync_api import sync_playwright, expect

B, shots = "http://localhost:3000", "docs/screenshots"
def ok(name): print("PASS", name)

with sync_playwright() as p:
    page = p.chromium.launch().new_page(viewport={"width": 1280, "height": 900})
    page.set_default_timeout(15000)
    page.goto(B); expect(page.get_by_role("heading", name="What would you like to eat today?")).to_be_visible()
    page.screenshot(path=f"{shots}/home.png"); ok("home page")

    email = f"e2e{int(time.time())}@example.test"
    page.goto(B + "/login"); page.get_by_role("button", name="Create an account").click()
    page.get_by_label("Email").fill(email); page.get_by_label("Password").fill("longpassword1")
    page.get_by_label("Delivery address").fill("12 Test Road")
    page.get_by_role("button", name="Sign up").click(); page.wait_for_url(B + "/"); ok("signup")
    page.goto(B + "/login"); page.get_by_role("button", name="Log out").click()
    page.get_by_label("Email").fill(email); page.get_by_label("Password").fill("longpassword1")
    page.locator("form button").click(); page.wait_for_url(B + "/"); ok("login")
    page.goto(B + "/profile"); expect(page.get_by_label("Delivery address")).to_have_value("12 Test Road"); ok("profile")

    page.goto(B); page.get_by_role("button", name="Find vegetarian biryani under ₹500").click()
    expect(page.get_by_text("search_restaurants")).to_be_visible(); ok("chat and tool activity")
    page.get_by_role("button", name="View menu").first.click()
    page.get_by_role("button", name="Add", exact=True).first.click()
    qty, total = page.get_by_test_id("qty"), page.get_by_test_id("total")
    expect(qty).to_have_text("1"); one = float(total.inner_text()[1:])
    page.get_by_role("button", name=re.compile("^More ")).click(); expect(qty).to_have_text("2")
    expect(total).to_have_text(f"₹{one*2:.2f}")
    page.get_by_role("button", name=re.compile("^Less ")).click(); expect(qty).to_have_text("1"); ok("cart add and quantities")
    page.screenshot(path=f"{shots}/chat-cart.png")
    page.get_by_role("button", name="Remove").click(); expect(total).to_have_text("₹0.00")
    page.get_by_role("button", name="Add", exact=True).first.click(); expect(qty).to_have_text("1"); ok("cart remove")

    page.get_by_role("button", name="Review order").click()
    dialog = page.get_by_role("dialog"); expect(dialog).to_contain_text("Total: ₹")
    page.screenshot(path=f"{shots}/confirm.png")
    page.get_by_role("button", name="Go back").click()
    page.goto(B + "/orders"); expect(page.get_by_text("No orders yet")).to_be_visible(); ok("no order without confirmation")

    page.goto(B); page.get_by_role("button", name="Review order").click()
    page.get_by_role("button", name="Place order").click()
    expect(page.get_by_text(re.compile("Order placed:"))).to_be_visible(); ok("confirmed order")
    page.goto(B + "/orders"); status = page.get_by_test_id("status")
    expect(status).to_have_text("PLACED"); expect(status).not_to_have_text("PLACED", timeout=20000); ok("tracking updates by itself")
    page.screenshot(path=f"{shots}/tracking.png")
    page.goto(B); page.get_by_role("button", name="Review order").is_disabled()
    page.get_by_role("button", name="Find vegetarian biryani under ₹500").click()
    page.get_by_role("button", name="View menu").first.click()
    page.get_by_role("button", name="Add", exact=True).first.click(); expect(qty).to_have_text("1")
    page.get_by_role("button", name="Review order").click(); page.get_by_role("button", name="Place order").click()
    expect(page.get_by_text(re.compile("Order placed:"))).to_be_visible()
    page.goto(B + "/orders"); page.get_by_role("button", name="Cancel order").first.click()
    expect(page.get_by_text("CANCELLED")).to_be_visible(); ok("cancel order")

    page.set_viewport_size({"width": 375, "height": 740})
    for path in ["/", "/login", "/profile", "/orders"]:
        page.goto(B + path); page.wait_for_load_state("networkidle")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), path
    page.goto(B); page.get_by_role("button", name=re.compile(r"^Cart \(")).click()
    expect(page.get_by_role("complementary", name="Cart")).to_be_visible()
    page.screenshot(path=f"{shots}/mobile-cart.png"); ok("mobile layout and cart")
