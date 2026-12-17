"""End-to-end UI smoke tests across all 9 Streamlit modules."""

from streamlit.testing.v1 import AppTest


MODULES = [
    "1. Executive Dashboard",
    "2. Dataset Explorer",
    "3. Wind Energy Analytics",
    "4. Power Prediction",
    "5. Anomaly Detection",
    "6. Intelligent Recommendations",
    "7. Optimization & Scenario Planner",
    "8. Model Performance",
    "9. Reports & Exports",
]


def test_all_streamlit_modules_render_without_exception():
    at = AppTest.from_file("app.py", default_timeout=45)
    at.run()
    assert not at.exception, f"Initial load failed: {at.exception}"

    for mod in MODULES:
        at.sidebar.radio[0].set_value(mod).run()
        assert not at.exception, f"Module {mod} raised exception: {at.exception}"
