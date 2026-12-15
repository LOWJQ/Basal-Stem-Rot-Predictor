from io import BytesIO

from flask import Blueprint, current_app, jsonify, request, send_file
from routes.accounts import request_owner
from services.database import (
    get_history,
    get_scan,
    get_scan_image,
    update_scan_payload, 
    update_scan_title,
    delete_scan,
    delete_all_scans,
)
from services.pdf_export import build_report_pdf
from services.excel_export import build_report_excel
from services.simulation_frames import DEFAULT_SIMULATION_EXPECTED_FRAMES, submit_simulation_frame_render
from services.simulate_future_heatmap import simulate_future_steps

history_bp = Blueprint("history", __name__)


@history_bp.route("/history", methods=["GET"])
def history():
    return jsonify({"scans": get_history(limit=20, device_id=request_owner())})


@history_bp.route("/history/<int:scan_id>", methods=["GET"])
def history_detail(scan_id):
    scan = get_scan(scan_id, request_owner())
    if scan is None:
        return jsonify({"error": "History entry not found"}), 404
    return jsonify({"scan": scan})


@history_bp.route("/history/<int:scan_id>/report", methods=["GET"])
def history_report(scan_id):
    scan = get_scan(scan_id, request_owner())
    if scan is None:
        return jsonify({"error": "History entry not found"}), 404

    payload = scan.get("payload") or {}
    report = payload.get("report")

    if report is None:
        return jsonify({"error": "Report data not available for this scan"}), 404

    return jsonify({"report": report})


@history_bp.get('/history/<int:scan_id>/image/<any(source,annotated):kind>')
def history_image(scan_id, kind):
    image = get_scan_image(scan_id, kind, request_owner())
    if image is None:
        return jsonify(error='Image not found.'), 404
    return send_file(BytesIO(image), mimetype='image/jpeg')


@history_bp.route("/history/<int:scan_id>/simulation-frames", methods=["GET"])
def history_simulation_frames(scan_id):
    scan = get_scan(scan_id, request_owner())
    if scan is None:
        return jsonify({"error": "History entry not found"}), 404

    payload = scan.get("payload") or {}
    if request.args.get("format") == "grid":
        initial_grid = payload.get("heatmap_grid")
        if not initial_grid:
            return jsonify(priority_frames=[])
        try:
            future_grids = simulate_future_steps(initial_grid, steps=DEFAULT_SIMULATION_EXPECTED_FRAMES - 1)
            return jsonify(priority_frames=[
                [
                    {"x": x, "y": y, "risk": cell["risk"]}
                    for y, row in enumerate(grid)
                    for x, cell in enumerate(row)
                ]
                for grid in [initial_grid, *future_grids]
            ])
        except (KeyError, IndexError, TypeError, ValueError):
            current_app.logger.warning("Priority projection unavailable for scan %s", scan_id)
            return jsonify(priority_frames=[])

    simulation_frames = payload.get("simulation_frames") or []
    simulation_status = payload.get("simulation_frames_status", "complete")
    simulation_expected_frames = payload.get(
        "simulation_expected_frames",
        len(simulation_frames),
    )

    if simulation_status not in ("complete", "error", "rendering"):
        started = submit_simulation_frame_render(scan_id)
        if started:
            simulation_status = "rendering"

    elif simulation_status == "error":
        payload["simulation_frames_status"] = "pending"
        update_scan_payload(scan_id, payload)
        submit_simulation_frame_render(scan_id)
        simulation_status = "rendering"

    return jsonify(
        {
            "simulation_frames": simulation_frames,
            "status": simulation_status,
            "expected_frames": simulation_expected_frames,
        }
    )

@history_bp.route("/history/<int:scan_id>/report/pdf", methods=["GET"])
def history_report_pdf(scan_id):
    scan = get_scan(scan_id, request_owner())
    if scan is None:
        return jsonify({"error": "History entry not found"}), 404

    payload = scan.get("payload") or {}
    report = payload.get("report")

    if report is None:
        return jsonify({"error": "Report data not available for this scan"}), 404

    pdf_buffer = build_report_pdf(report)
    filename = f"bsr-report-{scan_id}.pdf"
    return send_file(
        pdf_buffer,
        mimetype="application/pdf",
        as_attachment=True,
        download_name=filename,
    )


@history_bp.route("/history/<int:scan_id>/report/excel", methods=["GET"])
def history_report_excel(scan_id):
    scan = get_scan(scan_id, request_owner())
    if scan is None:
        return jsonify({"error": "History entry not found"}), 404

    payload = scan.get("payload") or {}
    report = payload.get("report")
    heatmap = payload.get("heatmap")

    if report is None or heatmap is None:
        return jsonify({"error": "Report data not available for this scan"}), 404

    excel_buffer = build_report_excel(payload)
    filename = f"bsr-data-{scan_id}.xlsx"
    return send_file(
        excel_buffer,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=filename,
    )


@history_bp.route("/history/<int:scan_id>", methods=["PATCH"])
def rename_history(scan_id):
    if get_scan(scan_id, request_owner()) is None:
        return jsonify({"error": "History entry not found"}), 404
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()

    if not title:
        return jsonify({"error": "Title is required"}), 400

    updated = update_scan_title(scan_id, title)
    if not updated:
        return jsonify({"error": "History entry not found"}), 404

    scan = get_scan(scan_id, request_owner())
    return jsonify({"message": "History entry renamed", "scan": scan})


@history_bp.route("/history/<int:scan_id>", methods=["DELETE"])
def remove_history(scan_id):
    if get_scan(scan_id, request_owner()) is None:
        return jsonify({"error": "History entry not found"}), 404
    deleted = delete_scan(scan_id)
    if not deleted:
        return jsonify({"error": "History entry not found"}), 404

    return jsonify({"message": "History entry deleted"})

@history_bp.route("/history", methods=["DELETE"])
def remove_all_history():
    delete_all_scans(request_owner())
    return jsonify({"message": "All history deleted"})
