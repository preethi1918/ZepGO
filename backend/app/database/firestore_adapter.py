import json
import logging
from typing import Any, Dict, Optional

from ..core.config import settings

logger = logging.getLogger("zepgo.database.firestore")


class FirestoreMirror:
    """
    Optional Cloud Firestore sync adapter.
    Operates ONLY when FIREBASE_PROJECT_ID and valid Firebase Admin credentials
    are configured and firebase-admin is installed; safely inactive otherwise.
    """

    def __init__(self) -> None:
        self._client = None
        self._initialized = False

    def is_available(self) -> bool:
        if not settings.is_firebase_configured():
            return False
        if self._initialized:
            return self._client is not None
        self._initialized = True
        try:
            import firebase_admin  # type: ignore
            from firebase_admin import credentials, firestore  # type: ignore

            if not firebase_admin._apps:
                if settings.firebase_credentials_json.strip().startswith("{"):
                    cred = credentials.Certificate(json.loads(settings.firebase_credentials_json))
                else:
                    cred = credentials.ApplicationDefault()
                firebase_admin.initialize_app(cred)
            self._client = firestore.client()
            return True
        except Exception as exc:
            logger.warning("Firestore initialization skipped: %s", exc)
            self._client = None
            return False

    def sync_document(self, collection: str, doc_id: str, payload: Dict[str, Any]) -> bool:
        if not self.is_available() or self._client is None:
            return False
        try:
            self._client.collection(collection).document(doc_id).set(payload, merge=True)
            return True
        except Exception as exc:
            logger.warning("Firestore write to %s/%s failed: %s", collection, doc_id, exc)
            return False

    def delete_document(self, collection: str, doc_id: str) -> bool:
        if not self.is_available() or self._client is None:
            return False
        try:
            self._client.collection(collection).document(doc_id).delete()
            return True
        except Exception as exc:
            logger.warning("Firestore delete %s/%s failed: %s", collection, doc_id, exc)
            return False


firestore_mirror = FirestoreMirror()
