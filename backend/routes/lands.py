from flask import Blueprint, jsonify, request

from services.database import (
    create_land,
    delete_land,
    get_land,
    get_lands,
    get_scans_by_land,
    update_land_name,
)

lands_bp = Blueprint("lands", __name__)


def _owned_land(land_id):
    land = get_land(land_id)
    device_id = request.headers.get("X-Device-Id", "unknown")
    return land if land and land.get("device_id") == device_id else None


@lands_bp.route("/lands", methods=["POST"])
def add_land():
    data = request.get_json(silent=True) or {}
    name = data.get("name") if isinstance(data, dict) else None
    if not isinstance(name, str) or not name.strip():
        return jsonify({"error": "Enter a land name"}), 400
    name = name.strip()
    if len(name) > 100:
        return jsonify({"error": "Land name must be 100 characters or fewer"}), 400
    land_id = create_land(name, request.headers.get("X-Device-Id", "unknown"))
    return jsonify({"land": get_land(land_id)}), 201


@lands_bp.route("/lands", methods=["GET"])
def list_lands():
    device_id = request.headers.get("X-Device-Id", "unknown")
    lands = get_lands(device_id)
    return jsonify({"lands": lands})


@lands_bp.route("/lands/<int:land_id>", methods=["GET"])
def get_land_detail(land_id):
    land = _owned_land(land_id)
    if land is None:
        return jsonify({"error": "Land not found"}), 404
    return jsonify({"land": land})


@lands_bp.route("/lands/<int:land_id>/scans", methods=["GET"])
def list_land_scans(land_id):
    land = _owned_land(land_id)
    if land is None:
        return jsonify({"error": "Land not found"}), 404
    scans = get_scans_by_land(land_id, include_payload=False)
    return jsonify({"scans": scans})


@lands_bp.route("/lands/<int:land_id>", methods=["PATCH"])
def rename_land(land_id):
    if _owned_land(land_id) is None:
        return jsonify({"error": "Land not found"}), 404
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Name is required"}), 400
    updated = update_land_name(land_id, name)
    if not updated:
        return jsonify({"error": "Land not found"}), 404
    land = get_land(land_id)
    return jsonify({"message": "Land renamed", "land": land})


@lands_bp.route("/lands/<int:land_id>", methods=["DELETE"])
def remove_land(land_id):
    if _owned_land(land_id) is None:
        return jsonify({"error": "Land not found"}), 404
    deleted = delete_land(land_id)
    if not deleted:
        return jsonify({"error": "Land not found"}), 404
    return jsonify({"message": "Land deleted"})
