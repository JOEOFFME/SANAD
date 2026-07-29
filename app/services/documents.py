import hashlib
import re
import zipfile
from html import unescape
from pathlib import Path
from xml.etree import ElementTree

from fastapi import HTTPException, UploadFile, status

from app.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx"}
ALLOWED_MEDIA_TYPES = {
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


async def read_upload(upload: UploadFile) -> tuple[bytes, str, str]:
    filename = Path(upload.filename or "").name
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Supported document formats are PDF, TXT, MD and DOCX.",
        )
    content = await upload.read(settings.document_max_size_bytes + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The document is empty.")
    if len(content) > settings.document_max_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Document exceeds {settings.document_max_size_mb} MB.",
        )
    media_type = upload.content_type or _media_type_for(extension)
    if upload.content_type and upload.content_type not in ALLOWED_MEDIA_TYPES:
        media_type = _media_type_for(extension)
    return content, filename, media_type


def checksum(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def extract_text(content: bytes, extension: str) -> str:
    if extension in {".txt", ".md"}:
        return _normalize(content.decode("utf-8", errors="replace"))
    if extension == ".docx":
        return _extract_docx(content)
    if extension == ".pdf":
        try:
            from pypdf import PdfReader
        except ImportError as exc:
            raise RuntimeError("PDF extraction requires the pypdf package.") from exc
        from io import BytesIO

        reader = PdfReader(BytesIO(content))
        return _normalize("\n".join(page.extract_text() or "" for page in reader.pages))
    raise ValueError(f"Unsupported document extension: {extension}")


def save_document(content: bytes, stored_name: str) -> Path:
    storage = settings.document_storage_dir.resolve()
    storage.mkdir(parents=True, exist_ok=True)
    destination = (storage / stored_name).resolve()
    if storage not in destination.parents:
        raise ValueError("Invalid storage destination.")
    destination.write_bytes(content)
    return destination


def remove_document(stored_name: str) -> None:
    storage = settings.document_storage_dir.resolve()
    path = (storage / stored_name).resolve()
    if storage in path.parents:
        path.unlink(missing_ok=True)


def find_excerpts(text: str | None, query: str, limit: int = 3) -> list[str]:
    if not text:
        return []
    terms = {
        token
        for token in re.findall(r"[a-zA-ZÀ-ÿ0-9]+", query.lower())
        if len(token) >= 4
    }
    sections = [part.strip() for part in re.split(r"\n{2,}", text) if part.strip()]
    scored = []
    for index, section in enumerate(sections):
        normalized = section.lower()
        score = sum(normalized.count(term) for term in terms)
        if score:
            scored.append((score, -index, section))
    return [
        section[:700] for _, _, section in sorted(scored, reverse=True)[:limit]
    ]


def _extract_docx(content: bytes) -> str:
    from io import BytesIO

    with zipfile.ZipFile(BytesIO(content)) as archive:
        xml = archive.read("word/document.xml")
    root = ElementTree.fromstring(xml)
    paragraphs = []
    namespace = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    for paragraph in root.iter(f"{namespace}p"):
        text = "".join(node.text or "" for node in paragraph.iter(f"{namespace}t"))
        if text.strip():
            paragraphs.append(unescape(text))
    return _normalize("\n\n".join(paragraphs))


def _normalize(text: str) -> str:
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _media_type_for(extension: str) -> str:
    return {
        ".pdf": "application/pdf",
        ".txt": "text/plain",
        ".md": "text/markdown",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }[extension]

