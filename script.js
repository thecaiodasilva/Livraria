// Lembre-se de restringir esta chave no Google Cloud Console
// para aceitar apenas https://thecaiodasilva.github.io/* e apenas a Books API.
const API_KEY = 'AIzaSyA4IvS30etNgLyimhOlIvu8Po4wBpj9JBk';
const DEFAULT_QUERY = 'subject:fiction';
const RESULTS_PER_PAGE = 12;

const FALLBACK_COVER =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">
            <rect width="100%" height="100%" fill="#D7CAB9"/>
            <rect x="16" y="16" width="268" height="418" rx="8" fill="none" stroke="#8C3D1F" stroke-width="2" stroke-dasharray="6 6"/>
            <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#8C3D1F" font-family="Georgia, serif" font-size="22">Sem capa</text>
        </svg>`
    );

let currentPage = 1;
let isLoading = false;
let hasMore = true;
let lastScrollPosition = 0;
let activeQuery = DEFAULT_QUERY;
let activeLanguage = 'pt';

// Elemento de carregamento
const loadingEl = document.createElement('div');
loadingEl.className = 'loading';
loadingEl.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Carregando...';
document.body.appendChild(loadingEl);

// Utilitários
function getCoverUrl(info) {
    const thumb = info?.imageLinks?.thumbnail || info?.imageLinks?.smallThumbnail;
    return thumb ? thumb.replace('http://', 'https://') : FALLBACK_COVER;
}

function escapeHtml(text = '') {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function stripHtml(html = '') {
    const div = document.createElement('div');
    div.innerHTML = html;
    return div.textContent || div.innerText || '';
}

// Função para analisar a busca com filtros (autor:, editora:, categoria:, isbn:, idioma:)
function parseSearchQuery(input) {
    const raw = input.trim();
    if (!raw) {
        return { query: DEFAULT_QUERY, language: 'pt' };
    }

    const filters = {
        query: [],
        author: '',
        publisher: '',
        category: '',
        isbn: '',
        language: ''
    };

    const filterMap = {
        autor: 'author',
        editora: 'publisher',
        categoria: 'category',
        isbn: 'isbn',
        idioma: 'language'
    };

    const parts = raw.split(/(autor|editora|categoria|isbn|idioma):/i);

    // O primeiro bloco antes de qualquer filtro é busca livre
    if (parts[0].trim()) {
        filters.query.push(parts[0].trim());
    }

    for (let i = 1; i < parts.length; i += 2) {
        const key = parts[i].toLowerCase();
        const value = (parts[i + 1] || '').trim();
        const mappedKey = filterMap[key];

        if (mappedKey && value) {
            filters[mappedKey] = value;
        }
    }

    let finalQuery = filters.query.join(' ');
    if (filters.author) finalQuery += ` inauthor:${filters.author}`;
    if (filters.publisher) finalQuery += ` inpublisher:${filters.publisher}`;
    if (filters.category) finalQuery += ` subject:${filters.category}`;
    if (filters.isbn) finalQuery += ` isbn:${filters.isbn}`;

    return {
        query: finalQuery.trim() || DEFAULT_QUERY,
        language: filters.language
    };
}

// Mensagem de estado (vazio / erro)
function showStatusMessage(message) {
    const results = document.getElementById('results');
    results.innerHTML = `<p style="text-align:center; padding:2rem; color:var(--light-text);">${escapeHtml(message)}</p>`;
}

// Função principal de busca
async function searchBooks(shouldReset = true) {
    if (shouldReset) {
        const input = document.getElementById('searchInput').value;
        const parsed = parseSearchQuery(input);
        activeQuery = parsed.query;
        activeLanguage = parsed.language;
        currentPage = 1;
        hasMore = true;
        document.getElementById('results').innerHTML = '<div class="results-grid"></div>';
    }

    if (isLoading || !hasMore) return;
    isLoading = true;
    loadingEl.style.display = 'block';

    try {
        const startIndex = (currentPage - 1) * RESULTS_PER_PAGE;
        let url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(activeQuery)}&startIndex=${startIndex}&maxResults=${RESULTS_PER_PAGE}&key=${API_KEY}`;
        if (activeLanguage) {
            url += `&langRestrict=${encodeURIComponent(activeLanguage)}`;
        }

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Erro na API: ${response.status}`);
        }

        const data = await response.json();
        const items = data.items || [];

        if (shouldReset && items.length === 0) {
            hasMore = false;
            showStatusMessage('Nenhum livro encontrado para essa busca. Tente outro termo.');
            return;
        }

        hasMore = items.length === RESULTS_PER_PAGE;
        displayResults(items, !shouldReset);
        currentPage++;
    } catch (error) {
        console.error('Erro:', error);
        if (shouldReset) {
            hasMore = false;
            showStatusMessage('Não foi possível carregar os livros agora. Tente novamente em instantes.');
        }
    } finally {
        isLoading = false;
        loadingEl.style.display = 'none';
    }
}

// Exibir resultados na grid
function displayResults(books, append = false) {
    let grid = document.querySelector('.results-grid');
    if (!grid) {
        document.getElementById('results').innerHTML = '<div class="results-grid"></div>';
        grid = document.querySelector('.results-grid');
    }

    if (!append) grid.innerHTML = '';

    books.forEach((book) => {
        const info = book.volumeInfo || {};
        const title = info.title || 'Título desconhecido';

        const card = document.createElement('div');
        card.className = 'book-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Ver detalhes de ${title}`);

        card.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                showFullDetails(book);
            }
        });

        card.innerHTML = `
            <img src="${getCoverUrl(info)}"
                 class="book-cover"
                 loading="lazy"
                 alt="${escapeHtml(title)}">
            <div class="book-title">${escapeHtml(title)}</div>
        `;

        card.addEventListener('click', () => showFullDetails(book));
        grid.appendChild(card);
    });
}

// Overlay de detalhes
function showFullDetails(book) {
    lastScrollPosition = window.scrollY;
    document.body.style.overflow = 'hidden';

    const info = book.volumeInfo || {};
    const title = info.title || 'Título desconhecido';
    const description = info.description ? stripHtml(info.description) : '';

    const overlay = document.createElement('div');
    overlay.className = 'book-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `Detalhes de ${title}`);

    overlay.innerHTML = `
        <div class="overlay-content">
            <button type="button" class="close-btn">&times; Fechar</button>
            <div class="full-details">
                <img src="${getCoverUrl(info)}" alt="${escapeHtml(title)}">
                <div class="details">
                    <h2>${escapeHtml(title)}</h2>
                    <div class="metadata">
                        ${info.authors ? `<p><strong>Autor(es):</strong> ${escapeHtml(info.authors.join(', '))}</p>` : ''}
                        ${info.publisher ? `<p><strong>Editora:</strong> ${escapeHtml(info.publisher)}</p>` : ''}
                        ${info.publishedDate ? `<p><strong>Publicação:</strong> ${escapeHtml(info.publishedDate)}</p>` : ''}
                        ${info.pageCount ? `<p><strong>Páginas:</strong> ${escapeHtml(String(info.pageCount))}</p>` : ''}
                        ${info.language ? `<p><strong>Idioma:</strong> ${escapeHtml(info.language.toUpperCase())}</p>` : ''}
                        ${info.averageRating ? `<p><strong>Avaliação:</strong> ${escapeHtml(String(info.averageRating))} ★ (${escapeHtml(String(info.ratingsCount || 0))} votos)</p>` : ''}
                        ${info.industryIdentifiers ? `<p><strong>ISBN:</strong> ${escapeHtml(info.industryIdentifiers.map((i) => i.identifier).join(', '))}</p>` : ''}
                        ${info.categories ? `<p><strong>Categorias:</strong> ${info.categories.map((c) => `<span>${escapeHtml(c)}</span>`).join('')}</p>` : ''}
                    </div>
                    ${description ? `<div class="description"><h3>Sinopse</h3><p>${escapeHtml(description)}</p></div>` : ''}
                    <div class="recommendations">
                        <h3>Livros Recomendados</h3>
                        <div class="recommendations-grid"></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Fechar no botão ou clicando fora do card
    overlay.querySelector('.close-btn').addEventListener('click', closeOverlay);
    overlay.addEventListener('click', (event) => {
        if (event.target === overlay) closeOverlay();
    });

    document.querySelector('.book-overlay')?.remove();
    document.body.appendChild(overlay);
    overlay.style.display = 'block';
    overlay.querySelector('.close-btn').focus();

    fetchRecommendations(book);
}

// Buscar recomendações (excluindo o próprio livro)
async function fetchRecommendations(book) {
    const info = book.volumeInfo || {};
    const searchTerm = info.categories?.[0] || info.authors?.[0] || info.title || DEFAULT_QUERY;
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(searchTerm)}&maxResults=5&key=${API_KEY}`;

    try {
        const response = await fetch(url);
        if (!response.ok) return;

        const data = await response.json();
        const filtered = (data.items || [])
            .filter((item) => item.id !== book.id)
            .slice(0, 3);

        displayRecommendations(filtered);
    } catch (error) {
        console.error('Erro nas recomendações:', error);
    }
}

// Exibir recomendações sem onclick inline
function displayRecommendations(books) {
    const grid = document.querySelector('.recommendations-grid');
    if (!grid) return;

    grid.innerHTML = '';

    if (books.length === 0) {
        grid.innerHTML = '<p style="color:var(--light-text); font-size:0.9rem;">Nenhuma recomendação encontrada.</p>';
        return;
    }

    books.forEach((book) => {
        const info = book.volumeInfo || {};
        const title = info.title || 'Título desconhecido';

        const card = document.createElement('div');
        card.className = 'recommendation-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Ver detalhes de ${title}`);

        card.innerHTML = `
            <img src="${getCoverUrl(info)}" loading="lazy" alt="${escapeHtml(title)}">
            <p>${escapeHtml(title)}</p>
        `;

        card.addEventListener('click', () => showFullDetails(book));
        card.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                showFullDetails(book);
            }
        });

        grid.appendChild(card);
    });
}

// Fechar overlay
function closeOverlay() {
    const overlay = document.querySelector('.book-overlay');
    if (overlay) {
        overlay.remove();
        document.body.style.overflow = 'auto';
        window.scrollTo(0, lastScrollPosition);
    }
}

// Event listeners
window.addEventListener('scroll', () => {
    const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
    if (scrollTop + clientHeight >= scrollHeight - 100 && !isLoading && hasMore) {
        searchBooks(false);
    }
});

document.querySelector('.search-container button').addEventListener('click', () => searchBooks(true));
document.getElementById('searchInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') searchBooks(true);
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.querySelector('.book-overlay')) {
        closeOverlay();
    }
});

// Busca inicial segura
searchBooks(true);
